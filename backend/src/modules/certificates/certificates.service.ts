import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma, StoredFile } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { FilesService, SignedFileUrl } from '../files/files.service';
import type { UploadedFile } from '../files/upload';
import { RequirementStatus, todayInTimezone } from '../status/status.engine';
import { StatusService } from '../status/status.service';
import { CertificateRecord, certificateRecord, CertificateWithFile } from './certificate.view';
import { CertificateListQueryDto, UploadCertificateDto } from './certificates.dto';
import { parseDay } from './dates';
import { resolveExpiry } from './expiry';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export interface CertificateView extends CertificateRecord {
  propertyName: string;
  propertyReference: string;
  complianceTypeName: string;
  /** Status of the requirement this certificate currently satisfies (current versions only). */
  requirementStatus?: RequirementStatus;
  /** When a newer version replaced this one (history only). */
  supersededAt?: string;
}

const JOINED = {
  file: true,
  property: { select: { name: true, reference: true } },
  complianceType: { select: { name: true } },
} as const;

type JoinedCertificate = Prisma.CertificateGetPayload<{ include: typeof JOINED }>;

/** Lower is more urgent. Superseded versions have no status and sort last. */
const URGENCY: Record<RequirementStatus, number> = { overdue: 0, missing: 1, due_soon: 2, valid: 3, store_only: 4, not_applicable: 5 };
const urgency = (c: CertificateView) => (c.requirementStatus ? URGENCY[c.requirementStatus] : 9);
const byExpiry = (a: CertificateView, b: CertificateView) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999');

function invalid(path: string, message: string): never {
  throw new BadRequestException({ message, errorSources: [{ path, message }] });
}

/** Certificate versions: upload, expiry, history and audited download (docs/08, section 6; task 4.7). */
@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly status: StatusService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, query: CertificateListQueryDto) {
    const current = query.current !== 'false';
    const search = query.search?.toLowerCase();

    const views = await runInContext(this.prisma, tenant, async (tx) => {
      const rows = await tx.certificate.findMany({
        where: {
          orgId: tenant.orgId,
          ...(current ? { isCurrent: true } : {}),
          ...(query.propertyId ? { propertyId: query.propertyId } : { property: { status: 'active' } }),
          ...(query.typeId ? { complianceTypeId: query.typeId } : {}),
        },
        include: JOINED,
      });
      return this.views(tx, tenant.orgId, rows);
    });

    const filtered = views.filter(
      (c) =>
        (!query.status || c.requirementStatus === query.status) &&
        (!search ||
          [c.propertyName, c.propertyReference, c.complianceTypeName, c.file?.name].some((v) => v?.toLowerCase().includes(search))),
    );
    const sort = query.sort ?? 'urgent';
    filtered.sort((a, b) =>
      sort === 'uploaded'
        ? b.createdAt.localeCompare(a.createdAt)
        : sort === 'expiry'
          ? byExpiry(a, b)
          : urgency(a) - urgency(b) || byExpiry(a, b),
    );
    return paginate(filtered, query.page ?? 1, query.limit ?? 25);
  }

  /** Counts of current certificates by status. Active properties only unless one is named. */
  async summary(tenant: TenantContext, propertyId?: string) {
    const views = await runInContext(this.prisma, tenant, async (tx) => {
      const rows = await tx.certificate.findMany({
        where: { orgId: tenant.orgId, isCurrent: true, ...(propertyId ? { propertyId } : { property: { status: 'active' } }) },
        include: JOINED,
      });
      return this.views(tx, tenant.orgId, rows);
    });
    const count = (s: RequirementStatus) => views.filter((c) => c.requirementStatus === s).length;
    return {
      current: views.length,
      overdue: count('overdue'),
      dueSoon: count('due_soon'),
      valid: count('valid'),
      stored: count('store_only'),
      calculated: views.filter((c) => c.expiryCalculated).length,
    };
  }

  /** Every version for the requirement this certificate belongs to, newest first. */
  async history(tenant: TenantContext, id: string): Promise<CertificateView[]> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const certificate = await this.findOrThrow(tx, id);
      const rows = await tx.certificate.findMany({
        where: { requirementId: certificate.requirementId },
        include: JOINED,
        orderBy: { version: 'desc' },
      });
      return this.views(tx, tenant.orgId, rows);
    });
  }

  async fileUrl(tenant: TenantContext, id: string, by: Performer): Promise<SignedFileUrl> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const certificate = await this.findOrThrow(tx, id);
      if (!certificate.file) throw new NotFoundException('This certificate has no file.');
      const signed = this.files.signDownload(tenant.orgId, certificate.file);
      await this.audit.recordBy(tx, by, {
        action: 'download',
        entityType: 'certificate',
        entityId: id,
        summary: `Downloaded ${certificate.complianceType.name} v${certificate.version} for ${certificate.property.name}`,
      });
      return signed;
    });
  }

  /** Adds a new version, which becomes current. Earlier versions are kept and stay downloadable. */
  async upload(tenant: TenantContext, input: UploadCertificateDto, file: UploadedFile | undefined, by: Performer): Promise<CertificateRecord> {
    let stored: StoredFile | undefined;
    try {
      return await runInContext(this.prisma, tenant, async (tx) => {
        // One upload at a time per requirement, so two cannot take the same version.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.requirementId}))`;

        const requirement = await tx.propertyRequirement.findUnique({
          where: { id: input.requirementId },
          include: { property: true, complianceType: true },
        });
        if (!requirement) throw new NotFoundException('Requirement not found');
        if (requirement.property.status === 'archived') {
          throw new ConflictException('This property is archived. Restore it before making changes.');
        }
        if (requirement.applicability === 'not_applicable') {
          throw new ConflictException('This requirement is marked not applicable. Mark it applicable before uploading.');
        }

        const { timezone } = await tx.organisation.findUniqueOrThrow({ where: { id: tenant.orgId }, select: { timezone: true } });
        const issueDate = parseDay('issueDate', input.issueDate, timezone);
        if (issueDate > todayInTimezone(timezone)) invalid('issueDate', 'The issue date cannot be in the future.');
        const entered = input.expiryDate ? parseDay('expiryDate', input.expiryDate, timezone) : undefined;
        if (entered && entered <= issueDate) invalid('expiryDate', 'The expiry date must be after the issue date.');
        const reviewDate = input.reviewDate ? parseDay('reviewDate', input.reviewDate, timezone) : undefined;

        const type = requirement.complianceType;
        const expiry = resolveExpiry({
          issueDate,
          expiryDate: entered,
          storeOnly: type.storeOnly,
          defaultRenewalMonths: type.defaultRenewalMonths,
          renewalMonthsOverride: requirement.renewalMonthsOverride,
        });
        if (expiry.required) invalid('expiryDate', `Enter the expiry date. ${type.name} has no fixed renewal cycle.`);

        const uploader = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
        stored = await this.files.storeUpload(
          tx,
          tenant,
          { buffer: file?.buffer, originalName: file?.originalname },
          'document',
          { by, entityType: 'property', entityId: requirement.propertyId },
        );

        const latest = await tx.certificate.aggregate({ where: { requirementId: requirement.id }, _max: { version: true } });
        const version = (latest._max.version ?? 0) + 1;
        await tx.certificate.updateMany({
          where: { requirementId: requirement.id, isCurrent: true },
          data: { isCurrent: false, supersededAt: new Date() },
        });
        const created: CertificateWithFile = await tx.certificate.create({
          data: {
            orgId: tenant.orgId,
            propertyId: requirement.propertyId,
            requirementId: requirement.id,
            complianceTypeId: type.id,
            version,
            issueDate: new Date(issueDate),
            reviewDate: reviewDate ? new Date(reviewDate) : null,
            expiryDate: expiry.expiryDate ? new Date(expiry.expiryDate) : null,
            expiryCalculated: expiry.calculated,
            fileId: stored.id,
            notes: input.notes ?? null,
            uploadedById: by.userId,
            uploadedByName: uploader.name,
          },
          include: { file: true },
        });

        const record = certificateRecord(created);
        await this.audit.recordBy(tx, by, {
          action: 'create',
          entityType: 'certificate',
          entityId: created.id,
          summary: `Uploaded ${type.name} v${version} for ${requirement.property.name}`,
          after: {
            version,
            issueDate: record.issueDate,
            expiryDate: record.expiryDate ?? null,
            expiryCalculated: record.expiryCalculated,
            fileName: stored.name,
          },
        });
        return record;
      });
    } catch (error) {
      // The row was rolled back with the transaction; do not leave its bytes behind.
      if (stored) await this.files.removeStored(stored.storageKey);
      throw error;
    }
  }

  private async findOrThrow(tx: Prisma.TransactionClient, id: string): Promise<JoinedCertificate> {
    const row = await tx.certificate.findUnique({ where: { id }, include: JOINED });
    if (!row) throw new NotFoundException('Certificate not found');
    return row;
  }

  private async views(tx: Prisma.TransactionClient, orgId: string, rows: JoinedCertificate[]): Promise<CertificateView[]> {
    if (!rows.length) return [];
    const snapshot = await this.status.snapshotForProperties(tx, orgId, [...new Set(rows.map((r) => r.propertyId))]);
    return rows.map((row) => {
      const requirementStatus = row.isCurrent
        ? snapshot.byProperty.get(row.propertyId)?.requirements.get(row.requirementId)?.status
        : undefined;
      return {
        ...certificateRecord(row),
        propertyName: row.property.name,
        propertyReference: row.property.reference,
        complianceTypeName: row.complianceType.name,
        ...(requirementStatus ? { requirementStatus } : {}),
        ...(row.supersededAt ? { supersededAt: row.supersededAt.toISOString() } : {}),
      };
    });
  }
}
