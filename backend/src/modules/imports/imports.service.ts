import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { ImportLog, Prisma, PropertyType } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { resolveExpiry } from '../certificates/expiry';
import { UK_POSTCODE } from '../organisations/settings.dto';
import { todayInTimezone } from '../status/status.engine';
import { DateFormat, FIELDS, ImportKind, parseCsv, parseImportDate, suggestMapping } from './csv';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;
type Tx = Prisma.TransactionClient;

export const MAX_ROWS = 5000;
const DRAFT_TTL_MS = 60 * 60_000;
/** A committed draft is kept, marked by this expiry, so a second commit says so. */
const COMMITTED = new Date(0);
const LARGE = { timeout: 120_000, maxWait: 10_000 };

interface PropertyRow {
  reference: string;
  name: string;
  line1: string;
  line2: string | null;
  city: string;
  postcode: string;
  type: PropertyType;
  units: number | null;
  floors: number | null;
}

interface CertificateRow {
  propertyId: string;
  propertyName: string;
  requirementId: string;
  complianceTypeId: string;
  issueDate: string;
  expiryDate: string | null;
  expiryCalculated: boolean;
  reviewDate: string | null;
  notes: string | null;
}

export interface PreviewRow {
  row: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
  warning?: string;
}

interface Checked {
  columns: string[];
  suggestedMapping: Record<string, string>;
  mapping: Record<string, string>;
  rows: PreviewRow[];
  errors: { row: number; message: string }[];
  duplicates: { row: number; identifier: string; existingId: string; reason: string }[];
  properties: Map<number, PropertyRow>;
  certificates: Map<number, CertificateRow>;
}

function invalid(path: string, message: string): never {
  throw new BadRequestException({ message, errorSources: [{ path, message }] });
}

const logView = (row: ImportLog) => ({
  _id: row.id,
  orgId: row.orgId,
  importType: row.importType,
  fileName: row.fileName,
  dateFormat: row.dateFormat,
  totalRows: row.totalRows,
  importedCount: row.importedCount,
  skippedCount: row.skippedCount,
  errorCount: row.errorCount,
  errors: row.errors,
  status: row.status,
  createdBy: { _id: row.createdById, name: row.createdByName },
  createdAt: row.createdAt.toISOString(),
});

/**
 * CSV import in two steps: preview stores a draft and changes nothing; commit checks every row again and
 * saves the good ones together (docs/08, section 10; tasks 7.1 to 7.3).
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, query: { importType?: ImportKind; page?: number; limit?: number }) {
    const rows = await runInContext(this.prisma, tenant, (tx) =>
      tx.importLog.findMany({
        where: { orgId: tenant.orgId, ...(query.importType ? { importType: query.importType } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    return paginate(rows.map(logView), query.page ?? 1, query.limit ?? 15);
  }

  async preview(
    tenant: TenantContext,
    kind: ImportKind,
    input: { fileName: string; csvText: string; dateFormat: DateFormat; mapping?: Record<string, string> },
    by: Performer,
  ) {
    return runInContext(
      this.prisma,
      tenant,
      async (tx) => {
        const checked = await this.check(tx, tenant.orgId, kind, input.csvText, input.dateFormat, input.mapping);
        await tx.importDraft.deleteMany({ where: { orgId: tenant.orgId, expiresAt: { gt: COMMITTED, lt: new Date() } } });
        const draft = await tx.importDraft.create({
          data: {
            orgId: tenant.orgId,
            importType: kind,
            fileName: input.fileName,
            dateFormat: input.dateFormat,
            csvText: input.csvText,
            mapping: checked.mapping,
            createdById: by.userId,
            expiresAt: new Date(Date.now() + DRAFT_TTL_MS),
          },
          select: { id: true },
        });
        const count = (s: PreviewRow['status']) => checked.rows.filter((r) => r.status === s).length;
        return {
          importId: draft.id,
          type: kind,
          fileName: input.fileName,
          dateFormat: input.dateFormat,
          columns: checked.columns,
          suggestedMapping: checked.suggestedMapping,
          mapping: checked.mapping,
          totalRows: checked.rows.length,
          validCount: count('valid'),
          duplicateCount: count('duplicate'),
          errorCount: count('error'),
          rows: checked.rows,
          errors: checked.errors,
          duplicates: checked.duplicates,
        };
      },
      LARGE,
    );
  }

  async commit(tenant: TenantContext, importId: string, skipDuplicates: boolean, by: Performer) {
    return runInContext(
      this.prisma,
      tenant,
      async (tx) => {
        // Imports of one organisation run one at a time, so duplicates are judged against saved rows.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`import:${tenant.orgId}`}))`;
        const draft = await tx.importDraft.findUnique({ where: { id: importId } });
        if (draft && draft.expiresAt.getTime() === COMMITTED.getTime()) throw new ConflictException('This import has already been committed.');
        if (!draft || draft.expiresAt.getTime() < Date.now()) throw new NotFoundException('This preview has expired. Upload the file again.');

        // The type comes from the draft, never from the address.
        const kind = draft.importType;
        const dateFormat = draft.dateFormat as DateFormat;
        const checked = await this.check(tx, tenant.orgId, kind, draft.csvText, dateFormat, draft.mapping as Record<string, string>);
        // A duplicate property reference is always skipped; a duplicate certificate may become a new version.
        const chosen = checked.rows.filter(
          (r) => r.status === 'valid' || (r.status === 'duplicate' && !skipDuplicates && kind === 'certificates'),
        );
        if (!chosen.length) invalid('importId', 'There are no valid rows to import. Fix errors or upload a new file.');

        const user = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
        if (kind === 'properties') await this.saveProperties(tx, tenant.orgId, chosen.map((r) => checked.properties.get(r.row)!));
        else await this.saveCertificates(tx, tenant.orgId, chosen.map((r) => checked.certificates.get(r.row)!), { id: by.userId, name: user.name });

        const errorCount = checked.rows.filter((r) => r.status === 'error').length;
        const skippedCount = checked.rows.length - chosen.length - errorCount;
        const log = await tx.importLog.create({
          data: {
            orgId: tenant.orgId,
            importType: kind,
            fileName: draft.fileName,
            dateFormat,
            totalRows: checked.rows.length,
            importedCount: chosen.length,
            skippedCount,
            errorCount,
            errors: checked.errors,
            status: errorCount || skippedCount ? 'partial' : 'completed',
            createdById: by.userId,
            createdByName: user.name,
          },
        });
        await tx.importDraft.update({ where: { id: importId }, data: { expiresAt: COMMITTED, csvText: '' } });
        const noun = kind === 'properties' ? (chosen.length === 1 ? 'property' : 'properties') : chosen.length === 1 ? 'certificate' : 'certificates';
        await this.audit.recordBy(tx, by, {
          action: 'import',
          entityType: kind === 'properties' ? 'property' : 'certificate',
          summary: `Imported ${chosen.length} ${noun} from ${draft.fileName}`,
          after: { importId: log.id, imported: chosen.length, skipped: skippedCount, errors: errorCount },
        });
        return { log: logView(log), importedCount: chosen.length, skippedCount, errorCount };
      },
      LARGE,
    );
  }

  private async check(
    tx: Tx,
    orgId: string,
    kind: ImportKind,
    csvText: string,
    dateFormat: DateFormat,
    requested?: Record<string, string>,
  ): Promise<Checked> {
    const { columns, records } = parseCsv(csvText);
    if (!columns.length || !records.length) invalid('csvText', 'The CSV needs a header row and at least one data row.');
    if (records.length > MAX_ROWS) invalid('csvText', `A file can hold at most ${MAX_ROWS} rows. Split it and import each part.`);

    const suggestedMapping = suggestMapping(columns, kind);
    const chosen = requested && Object.keys(requested).length ? requested : suggestedMapping;
    const mapping = Object.fromEntries(
      FIELDS[kind].flatMap((f) => (typeof chosen[f.key] === 'string' && columns.includes(chosen[f.key]) ? [[f.key, chosen[f.key]]] : [])),
    );
    const checked: Checked = { columns, suggestedMapping, mapping, rows: [], errors: [], duplicates: [], properties: new Map(), certificates: new Map() };
    const judge = kind === 'properties' ? await this.propertyJudge(tx, orgId, checked) : await this.certificateJudge(tx, orgId, dateFormat, checked);

    records.forEach((raw, index) => {
      const row = index + 1;
      const mapped = Object.fromEntries(Object.entries(mapping).map(([key, column]) => [key, raw[column] ?? '']));
      const { errors, duplicate } = judge(row, mapped);
      errors.forEach((message) => checked.errors.push({ row, message }));
      if (duplicate && !errors.length) checked.duplicates.push({ row, ...duplicate });
      checked.rows.push({
        row,
        raw,
        mapped,
        status: errors.length ? 'error' : duplicate ? 'duplicate' : 'valid',
        errors,
        ...(duplicate && !errors.length ? { warning: duplicate.reason } : {}),
      });
    });
    return checked;
  }

  private async propertyJudge(tx: Tx, orgId: string, checked: Checked) {
    const existing = new Map(
      (await tx.property.findMany({ where: { orgId }, select: { id: true, reference: true } })).map((p) => [p.reference.toLowerCase(), p.id]),
    );
    const seen = new Set<string>();

    return (row: number, m: Record<string, string>) => {
      const errors: string[] = [];
      const need = (value: string | undefined, label: string, max: number) => {
        if (!value) errors.push(`${label} is required.`);
        else if (value.length > max) errors.push(`${label} is longer than ${max} characters.`);
      };
      need(m.reference, 'Property reference', 40);
      need(m.name, 'Property name', 200);
      need(m.line1, 'Address line 1', 200);
      need(m.city, 'City', 100);
      if ((m.line2 ?? '').length > 200) errors.push('Address line 2 is longer than 200 characters.');
      const postcode = (m.postcode ?? '').toUpperCase();
      if (!UK_POSTCODE.test(postcode)) errors.push('Enter a valid UK postcode.');
      const type = (m.type ?? '').toLowerCase() as PropertyType;
      const types = Object.values(PropertyType);
      if (!types.includes(type)) errors.push(`Property type must be one of: ${types.join(', ')}.`);
      const number = (value: string | undefined, label: string) => {
        if (value && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 10_000)) errors.push(`${label} must be a whole number from 1 to 10000.`);
        return value ? Number(value) : null;
      };
      const units = number(m.units, 'Units');
      const floors = number(m.floors, 'Floors');
      if (errors.length) return { errors };

      const key = m.reference.toLowerCase();
      const duplicate = existing.has(key)
        ? { identifier: m.reference, existingId: existing.get(key)!, reason: `Property reference ${m.reference} already exists.` }
        : seen.has(key)
          ? { identifier: m.reference, existingId: '', reason: `Duplicate reference ${m.reference} earlier in this CSV.` }
          : undefined;
      seen.add(key);
      checked.properties.set(row, { reference: m.reference, name: m.name, line1: m.line1, line2: m.line2 || null, city: m.city, postcode, type, units, floors });
      return { errors, duplicate };
    };
  }

  private async certificateJudge(tx: Tx, orgId: string, dateFormat: DateFormat, checked: Checked) {
    const { timezone } = await tx.organisation.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
    const today = todayInTimezone(timezone);
    const properties = new Map(
      (await tx.property.findMany({ where: { orgId }, select: { id: true, name: true, reference: true, status: true } })).map((p) => [
        p.reference.toLowerCase(),
        p,
      ]),
    );
    const types = await tx.complianceType.findMany({ where: { active: true, OR: [{ orgId: null }, { orgId }] } });
    const byCode = new Map(types.map((t) => [t.code.toLowerCase(), t]));
    const byName = new Map(types.map((t) => [t.name.toLowerCase(), t]));
    const requirements = new Map(
      (await tx.propertyRequirement.findMany({ where: { orgId } })).map((r) => [`${r.propertyId}:${r.complianceTypeId}`, r]),
    );
    const saved = new Set(
      (await tx.certificate.findMany({ where: { orgId }, select: { requirementId: true, issueDate: true } })).map(
        (c) => `${c.requirementId}:${c.issueDate.toISOString().slice(0, 10)}`,
      ),
    );
    const seen = new Set<string>();

    return (row: number, m: Record<string, string>) => {
      const errors: string[] = [];
      const property = properties.get((m.propertyReference ?? '').toLowerCase());
      if (!m.propertyReference) errors.push('Property reference is required.');
      else if (!property) errors.push(`Property "${m.propertyReference}" was not found.`);
      else if (property.status === 'archived') errors.push(`Property "${m.propertyReference}" is archived.`);

      const code = (m.complianceCode ?? '').toLowerCase();
      const type = byCode.get(code) ?? byName.get(code);
      if (!code) errors.push('Compliance code is required.');
      else if (!type) errors.push(`Compliance type "${m.complianceCode}" is not active.`);

      const date = (value: string | undefined, label: string) => {
        if (!value) return null;
        const parsed = parseImportDate(value, dateFormat);
        if (!parsed) errors.push(`${label} "${value}" does not match ${dateFormat}.`);
        return parsed;
      };
      if (!m.issueDate) errors.push('Issue date is required.');
      const issueDate = date(m.issueDate, 'Issue date');
      const expiry = date(m.expiryDate, 'Expiry date');
      const reviewDate = date(m.reviewDate, 'Review date');
      if (issueDate && issueDate > today) errors.push('Issue date cannot be in the future.');
      if (issueDate && expiry && expiry <= issueDate) errors.push('Expiry date must be after the issue date.');
      if ((m.notes ?? '').length > 2000) errors.push('Notes are longer than 2000 characters.');
      if (errors.length || !property || !type || !issueDate) return { errors };

      const requirement = requirements.get(`${property.id}:${type.id}`);
      if (!requirement) return { errors: [`${type.code} is not tracked on ${property.reference}.`] };
      if (requirement.applicability === 'not_applicable') return { errors: [`${type.code} is marked not applicable on ${property.reference}.`] };
      const resolved = resolveExpiry({
        issueDate,
        expiryDate: expiry ?? undefined,
        storeOnly: type.storeOnly,
        defaultRenewalMonths: type.defaultRenewalMonths,
        renewalMonthsOverride: requirement.renewalMonthsOverride,
      });
      if (resolved.required) return { errors: [`Expiry date is required: ${type.code} has no fixed renewal cycle.`] };

      const key = `${requirement.id}:${issueDate}`;
      const duplicate =
        saved.has(key) || seen.has(key)
          ? {
              identifier: `${property.reference} · ${type.code}`,
              existingId: property.id,
              reason: `A ${type.code} certificate issued on ${issueDate} already exists for ${property.reference}.`,
            }
          : undefined;
      seen.add(key);
      checked.certificates.set(row, {
        propertyId: property.id,
        propertyName: property.name,
        requirementId: requirement.id,
        complianceTypeId: type.id,
        issueDate,
        expiryDate: resolved.expiryDate,
        expiryCalculated: resolved.calculated,
        reviewDate,
        notes: m.notes || null,
      });
      return { errors, duplicate };
    };
  }

  private async saveProperties(tx: Tx, orgId: string, rows: PropertyRow[]): Promise<void> {
    const types = await tx.complianceType.findMany({ where: { active: true, OR: [{ orgId: null }, { orgId }] }, select: { id: true, applicableTo: true } });
    for (const r of rows) {
      const { id } = await tx.property.create({
        data: {
          orgId,
          reference: r.reference,
          name: r.name,
          addressLine1: r.line1,
          addressLine2: r.line2,
          city: r.city,
          postcode: r.postcode,
          type: r.type,
          units: r.units,
          floors: r.floors,
        },
        select: { id: true },
      });
      const wanted = types.filter((t) => t.applicableTo.includes(r.type));
      if (wanted.length) {
        await tx.propertyRequirement.createMany({
          data: wanted.map((t) => ({ orgId, propertyId: id, complianceTypeId: t.id, applicability: 'applicable' as const })),
          skipDuplicates: true,
        });
      }
    }
  }

  /**
   * Oldest first, so the newest certificate ends up current. A row older than the current certificate is
   * kept as history and does not replace it. Imported certificates have no file.
   */
  private async saveCertificates(tx: Tx, orgId: string, rows: CertificateRow[], uploader: { id: string; name: string }): Promise<void> {
    for (const r of [...rows].sort((a, b) => a.issueDate.localeCompare(b.issueDate))) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${r.requirementId}))`;
      const latest = await tx.certificate.aggregate({ where: { requirementId: r.requirementId }, _max: { version: true } });
      const current = await tx.certificate.findFirst({ where: { requirementId: r.requirementId, isCurrent: true } });
      const issued = new Date(r.issueDate);
      const becomesCurrent = !current || current.issueDate <= issued;
      if (becomesCurrent && current) {
        await tx.certificate.update({ where: { id: current.id }, data: { isCurrent: false, supersededAt: new Date() } });
      }
      await tx.certificate.create({
        data: {
          orgId,
          propertyId: r.propertyId,
          requirementId: r.requirementId,
          complianceTypeId: r.complianceTypeId,
          version: (latest._max.version ?? 0) + 1,
          isCurrent: becomesCurrent,
          supersededAt: becomesCurrent ? null : new Date(),
          issueDate: issued,
          reviewDate: r.reviewDate ? new Date(r.reviewDate) : null,
          expiryDate: r.expiryDate ? new Date(r.expiryDate) : null,
          expiryCalculated: r.expiryCalculated,
          notes: r.notes,
          uploadedById: uploader.id,
          uploadedByName: uploader.name,
        },
      });
    }
  }
}
