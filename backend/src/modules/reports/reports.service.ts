import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma, StoredFile } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { FilesService, fileSummary, SignedFileUrl } from '../files/files.service';
import { todayInTimezone } from '../status/status.engine';
import { StatusService } from '../status/status.service';
import { renderPortfolioPdf, PortfolioRow } from './report.portfolio';
import { renderReportPdf } from './report.pdf';
import { buildSnapshot, DISCLAIMER_VERSION } from './report.snapshot';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;
type ReportRow = Prisma.ReportGetPayload<{ include: { file: true } }>;

interface SnapshotData {
  property: { name: string };
  organisation: { name: string };
}

function view(row: ReportRow, withData: boolean) {
  return {
    _id: row.id,
    propertyId: row.propertyId,
    reference: row.reference,
    generatedBy: { _id: row.generatedById, name: row.generatedByName },
    generatedAt: row.generatedAt.toISOString(),
    file: fileSummary(row.file),
    snapshot: row.snapshot,
    ...(withData ? { snapshotData: row.snapshotData } : {}),
    disclaimerVersion: row.disclaimerVersion,
    // The name as it was when the report was made.
    propertyName: (row.snapshotData as unknown as SnapshotData).property.name,
  };
}

/** Immutable property reports with a server-generated PDF (docs/08, section 9; tasks 6.2 and 6.3). */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly status: StatusService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, query: { propertyId?: string; search?: string }) {
    const rows = await runInContext(this.prisma, tenant, (tx) =>
      tx.report.findMany({
        where: { orgId: tenant.orgId, ...(query.propertyId ? { propertyId: query.propertyId } : {}) },
        include: { file: true },
        orderBy: [{ generatedAt: 'desc' }, { reference: 'desc' }],
      }),
    );
    const search = query.search?.toLowerCase();
    return rows
      .map((r) => view(r, false))
      .filter((r) => !search || [r.reference, r.propertyName, r.generatedBy.name].some((v) => v.toLowerCase().includes(search)));
  }

  async get(tenant: TenantContext, id: string) {
    return runInContext(this.prisma, tenant, async (tx) => view(await this.findOrThrow(tx, id), true));
  }

  async generate(tenant: TenantContext, propertyId: string, by: Performer) {
    let stored: StoredFile | undefined;
    try {
      return await runInContext(this.prisma, tenant, async (tx) => {
        // One report at a time per organisation, so two never take the same reference.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`report:${tenant.orgId}`}))`;
        const property = await tx.property.findUnique({ where: { id: propertyId } });
        if (!property) throw new NotFoundException('Property not found');
        if (property.status === 'archived') throw new ConflictException('This property is archived. Restore it before making changes.');

        const snapshot = await buildSnapshot(tx, this.status, tenant.orgId, propertyId);
        const generatedAt = new Date();
        const reference = await this.nextReference(tx, tenant.orgId, property.reference, todayInTimezone(snapshot.timezone, generatedAt));
        const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
        const pdf = await renderReportPdf({ reference, generatedAt, generatedByName: user.name, snapshot });
        stored = await this.files.storeUpload(tx, tenant, { buffer: pdf, originalName: `${reference}.pdf` }, 'document', {
          by,
          entityType: 'property',
          entityId: propertyId,
        });

        const row = await tx.report.create({
          data: {
            orgId: tenant.orgId,
            propertyId,
            reference,
            generatedById: by.userId,
            generatedByName: user.name,
            generatedAt,
            fileId: stored.id,
            snapshot: snapshot.summary,
            snapshotData: snapshot.data as unknown as Prisma.InputJsonValue,
            disclaimerVersion: DISCLAIMER_VERSION,
          },
          include: { file: true },
        });
        await this.audit.recordBy(tx, by, {
          action: 'export',
          entityType: 'report',
          entityId: row.id,
          summary: `Generated report ${reference}`,
        });
        return view(row, true);
      });
    } catch (error) {
      if (stored) await this.files.removeStored(stored.storageKey);
      throw error;
    }
  }

  async fileUrl(tenant: TenantContext, id: string, by: Performer): Promise<SignedFileUrl> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const row = await this.findOrThrow(tx, id);
      const signed = this.files.signDownload(tenant.orgId, row.file);
      await this.audit.recordBy(tx, by, {
        action: 'download',
        entityType: 'report',
        entityId: id,
        summary: `Downloaded report ${row.reference}`,
      });
      return signed;
    });
  }

  /**
   * One PDF summarising every active property. It is stored like a property report, and the signed
   * download link is returned. Each property is read with the same snapshot as its own report.
   */
  async generatePortfolio(tenant: TenantContext, by: Performer): Promise<SignedFileUrl> {
    let stored: StoredFile | undefined;
    try {
      return await runInContext(this.prisma, tenant, async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`report:${tenant.orgId}`}))`;
        const org = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId }, select: { name: true, timezone: true } });
        const properties = await tx.property.findMany({
          where: { status: 'active' },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, reference: true, type: true },
        });
        const rows: PortfolioRow[] = [];
        for (const property of properties) {
          const { summary } = await buildSnapshot(tx, this.status, tenant.orgId, property.id);
          rows.push({
            name: property.name,
            reference: property.reference,
            type: property.type,
            rag: summary.rag,
            overdue: summary.overdue,
            dueSoon: summary.dueSoon,
            missing: summary.missing,
            openActions: summary.openActions,
          });
        }
        const generatedAt = new Date();
        const today = todayInTimezone(org.timezone, generatedAt).replace(/-/g, '');
        const reference = `ACT-PORTFOLIO-${today}-${randomUUID().slice(0, 6).toUpperCase()}`;
        const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
        const pdf = await renderPortfolioPdf({ reference, generatedAt, generatedByName: user.name, organisationName: org.name, rows });
        stored = await this.files.storeUpload(tx, tenant, { buffer: pdf, originalName: `${reference}.pdf` }, 'document', {
          by,
          entityType: 'organisation',
          entityId: tenant.orgId,
        });
        await this.audit.recordBy(tx, by, {
          action: 'export',
          entityType: 'organisation',
          entityId: tenant.orgId,
          summary: `Generated portfolio summary ${reference} (${rows.length} properties)`,
        });
        return this.files.signDownload(tenant.orgId, stored);
      });
    } catch (error) {
      if (stored) await this.files.removeStored(stored.storageKey);
      throw error;
    }
  }

  private async nextReference(tx: Prisma.TransactionClient, orgId: string, propertyReference: string, today: string): Promise<string> {
    const prefix = `ACT-${propertyReference.replace(/[^A-Za-z0-9]/g, '')}-${today.replace(/-/g, '')}`;
    for (let n = (await tx.report.count({ where: { orgId, reference: { startsWith: `${prefix}-` } } })) + 1; ; n += 1) {
      const reference = `${prefix}-${String(n).padStart(2, '0')}`;
      if (!(await tx.report.findFirst({ where: { orgId, reference }, select: { id: true } }))) return reference;
    }
  }

  private async findOrThrow(tx: Prisma.TransactionClient, id: string): Promise<ReportRow> {
    const row = await tx.report.findUnique({ where: { id }, include: { file: true } });
    if (!row) throw new NotFoundException('Report not found');
    return row;
  }
}
