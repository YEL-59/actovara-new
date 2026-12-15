import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../../common/api-result';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, Property, PropertyType, StoredFile } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { FilesService } from '../files/files.service';
import type { UploadedFile } from '../files/upload';
import type { EvaluatedProperty, Rag } from '../status/status.engine';
import { StatusService } from '../status/status.service';
import { CreatePropertyDto, PropertyContactDto, PropertyListQueryDto, UpdatePropertyDto } from './properties.dto';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;
type PropertyWithCover = Property & { coverFile: Pick<StoredFile, 'id' | 'name' | 'mimeType' | 'scanStatus' | 'storageKey'> | null };

export interface PropertyContact {
  name: string;
  role?: string;
  email?: string;
  phone?: string;
}

export interface PropertyView {
  _id: string;
  orgId: string;
  reference: string;
  name: string;
  address: { line1: string; line2?: string; city: string; postcode: string };
  type: PropertyType;
  units?: number;
  floors?: number;
  managerId?: string;
  contacts: PropertyContact[];
  coverImageUrl?: string;
  status: 'active' | 'archived';
  ragStatus: Rag;
  counts: EvaluatedProperty['counts'];
  nextDue?: { date: string; complianceTypeName: string };
  createdAt: string;
  updatedAt: string;
}

const ARCHIVED_MESSAGE = 'This property is archived. Restore it before making changes.';
const DUPLICATE_REF = 'That reference is already used by another property.';
const RAG_ORDER: Record<Rag, number> = { red: 0, amber: 1, green: 2 };

const COVER_SELECT = { id: true, name: true, mimeType: true, scanStatus: true, storageKey: true } as const;

function normalizeContacts(contacts?: PropertyContactDto[]): PropertyContact[] {
  return (contacts ?? []).map((c) => ({
    name: c.name,
    ...(c.role ? { role: c.role } : {}),
    ...(c.email ? { email: c.email.toLowerCase() } : {}),
    ...(c.phone ? { phone: c.phone } : {}),
  }));
}

function asContacts(raw: Prisma.JsonValue): PropertyContact[] {
  return Array.isArray(raw) ? (raw as unknown as PropertyContact[]) : [];
}

/**
 * Property portfolio CRUD, archive/restore, manager/contact management, requirement seeding,
 * cover photo storage and computed RAG/status filtering (docs/08, section 5; task 4.4).
 */
@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly status: StatusService,
    private readonly audit: AuditService,
  ) {}

  async list(tenant: TenantContext, query: PropertyListQueryDto) {
    const statusFilter = query.status ?? 'active';
    const search = query.search?.trim();

    return runInContext(this.prisma, tenant, async (tx) => {
      const where: Prisma.PropertyWhereInput = {
        orgId: tenant.orgId,
        ...(statusFilter === 'all' ? {} : { status: statusFilter }),
        ...(query.type ? { type: query.type } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { reference: { contains: search, mode: 'insensitive' } },
                { addressLine1: { contains: search, mode: 'insensitive' } },
                { addressLine2: { contains: search, mode: 'insensitive' } },
                { city: { contains: search, mode: 'insensitive' } },
                { postcode: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const rows = await tx.property.findMany({ where, include: { coverFile: { select: COVER_SELECT } } });
      if (rows.length === 0) return paginate<PropertyView>([], query.page ?? 1, query.limit ?? 50);

      const snapshot = await this.status.snapshotForProperties(
        tx,
        tenant.orgId,
        rows.map((p) => p.id),
      );

      let views = rows.map((row) => this.toView(tenant.orgId, row, snapshot.byProperty.get(row.id)));
      if (query.rag) views = views.filter((v) => v.ragStatus === query.rag);
      if (query.actionStatus) {
        views = views.filter((v) => {
          if (query.actionStatus === 'none') return v.counts.openActions === 0;
          if (query.actionStatus === 'has_overdue') return v.counts.overdueActions > 0;
          return v.counts.openActions > 0;
        });
      }

      const sorters: Record<NonNullable<PropertyListQueryDto['sort']>, (a: PropertyView, b: PropertyView) => number> = {
        address: (a, b) => a.address.line1.localeCompare(b.address.line1, 'en-GB', { numeric: true }),
        name: (a, b) => a.name.localeCompare(b.name, 'en-GB'),
        next_due: (a, b) => (a.nextDue?.date ?? '9999').localeCompare(b.nextDue?.date ?? '9999'),
        rag: (a, b) => RAG_ORDER[a.ragStatus] - RAG_ORDER[b.ragStatus] || a.name.localeCompare(b.name, 'en-GB'),
        open_actions: (a, b) => b.counts.openActions - a.counts.openActions,
      };
      views.sort(sorters[query.sort ?? 'address']);
      if (query.order === 'desc') views.reverse();

      return paginate(views, query.page ?? 1, query.limit ?? 50);
    });
  }

  async get(tenant: TenantContext, id: string): Promise<PropertyView> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const row = await this.findOrThrow(tx, id);
      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [row.id]);
      return this.toView(tenant.orgId, row, snapshot.byProperty.get(row.id));
    });
  }

  async create(tenant: TenantContext, input: CreatePropertyDto, by: Performer): Promise<PropertyView> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const managerId = input.managerId || null;
      if (managerId) await this.assertActiveManager(tx, tenant.orgId, managerId);

      const reference = input.reference?.trim()
        ? await this.assertUniqueReference(tx, tenant.orgId, input.reference.trim())
        : await this.nextReference(tx, tenant.orgId);

      let created: PropertyWithCover;
      try {
        created = await tx.property.create({
          data: {
            orgId: tenant.orgId,
            reference,
            name: input.name,
            addressLine1: input.address.line1,
            addressLine2: input.address.line2 || null,
            city: input.address.city,
            postcode: input.address.postcode.toUpperCase(),
            type: input.type,
            units: input.units ?? null,
            floors: input.floors ?? null,
            managerId,
            contacts: normalizeContacts(input.contacts) as unknown as Prisma.InputJsonValue,
            coverPreset: input.coverImageUrl || null,
          },
          include: { coverFile: { select: COVER_SELECT } },
        });
      } catch (error) {
        this.rethrowDuplicateRef(error);
      }

      await this.seedRequirementsForType(tx, tenant.orgId, created.id, created.type);
      await this.audit.recordBy(tx, by, {
        action: 'create',
        entityType: 'property',
        entityId: created.id,
        summary: `Created property ${created.name} (${created.reference})`,
        after: this.auditedFields(created),
      });

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [created.id]);
      return this.toView(tenant.orgId, created, snapshot.byProperty.get(created.id));
    });
  }

  async update(tenant: TenantContext, id: string, input: UpdatePropertyDto, by: Performer): Promise<PropertyView> {
    let oldCoverKey: string | undefined;

    const view = await runInContext(this.prisma, tenant, async (tx) => {
      const existing = await this.findOrThrow(tx, id);
      if (existing.status === 'archived') throw new ConflictException(ARCHIVED_MESSAGE);

      let managerId: string | null | undefined;
      if (input.managerId !== undefined) {
        managerId = input.managerId || null;
        if (managerId) await this.assertActiveManager(tx, tenant.orgId, managerId);
      }

      let reference: string | undefined;
      if (input.reference !== undefined && input.reference.trim() !== '') {
        reference = await this.assertUniqueReference(tx, tenant.orgId, input.reference.trim(), id);
      }

      const data: Prisma.PropertyUncheckedUpdateInput = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(reference !== undefined ? { reference } : {}),
        ...(input.address
          ? {
              addressLine1: input.address.line1,
              addressLine2: input.address.line2 || null,
              city: input.address.city,
              postcode: input.address.postcode.toUpperCase(),
            }
          : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.units !== undefined ? { units: input.units } : {}),
        ...(input.floors !== undefined ? { floors: input.floors } : {}),
        ...(managerId !== undefined ? { managerId } : {}),
        ...(input.contacts !== undefined
          ? { contacts: normalizeContacts(input.contacts) as unknown as Prisma.InputJsonValue }
          : {}),
      };

      if (input.coverImageUrl !== undefined) {
        if (input.coverImageUrl) {
          data.coverPreset = input.coverImageUrl;
          if (existing.coverFileId) {
            data.coverFileId = null;
            oldCoverKey = existing.coverFile?.storageKey;
          }
        } else {
          data.coverPreset = null;
        }
      }

      let updated: PropertyWithCover;
      try {
        updated = await tx.property.update({
          where: { id },
          data,
          include: { coverFile: { select: COVER_SELECT } },
        });
      } catch (error) {
        this.rethrowDuplicateRef(error);
      }

      if (input.type && input.type !== existing.type) {
        // Type changes only add missing requirements and never remove existing ones (docs/08, section 5).
        await this.seedRequirementsForType(tx, tenant.orgId, id, input.type);
      }

      const diff = changes(this.auditedFields(existing), this.auditedFields(updated));
      if (diff) {
        await this.audit.recordBy(tx, by, {
          action: 'update',
          entityType: 'property',
          entityId: id,
          summary: `Updated property ${updated.name}`,
          ...diff,
        });
      }

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [id]);
      return this.toView(tenant.orgId, updated, snapshot.byProperty.get(id));
    });

    if (oldCoverKey) await this.files.removeStored(oldCoverKey);
    return view;
  }

  async archive(tenant: TenantContext, id: string, reason: string | undefined, by: Performer): Promise<PropertyView> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const existing = await this.findOrThrow(tx, id);
      if (existing.status === 'archived') throw new ConflictException('This property is already archived.');

      const updated = await tx.property.update({
        where: { id },
        data: { status: 'archived' },
        include: { coverFile: { select: COVER_SELECT } },
      });
      await this.audit.recordBy(tx, by, {
        action: 'archive',
        entityType: 'property',
        entityId: id,
        summary: `Archived property ${updated.name}${reason ? `: ${reason}` : ''}`,
        before: { status: 'active' },
        after: { status: 'archived', ...(reason ? { reason } : {}) },
      });

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [id]);
      return this.toView(tenant.orgId, updated, snapshot.byProperty.get(id));
    });
  }

  async restore(tenant: TenantContext, id: string, by: Performer): Promise<PropertyView> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const existing = await this.findOrThrow(tx, id);
      if (existing.status === 'active') throw new ConflictException('This property is already active.');

      const updated = await tx.property.update({
        where: { id },
        data: { status: 'active' },
        include: { coverFile: { select: COVER_SELECT } },
      });
      await this.audit.recordBy(tx, by, {
        action: 'update',
        entityType: 'property',
        entityId: id,
        summary: `Restored property ${updated.name}`,
        before: { status: 'archived' },
        after: { status: 'active' },
      });

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [id]);
      return this.toView(tenant.orgId, updated, snapshot.byProperty.get(id));
    });
  }

  async uploadCover(tenant: TenantContext, id: string, file: UploadedFile | undefined, by: Performer): Promise<PropertyView> {
    let oldCoverKey: string | undefined;

    const view = await runInContext(this.prisma, tenant, async (tx) => {
      const existing = await this.findOrThrow(tx, id);
      if (existing.status === 'archived') throw new ConflictException(ARCHIVED_MESSAGE);

      const stored = await this.files.storeUpload(
        tx,
        tenant,
        { buffer: file?.buffer, originalName: file?.originalname },
        'photo',
        { by, entityType: 'property', entityId: id },
      );

      oldCoverKey = existing.coverFile?.storageKey;
      const updated = await tx.property.update({
        where: { id },
        data: { coverFileId: stored.id, coverPreset: null },
        include: { coverFile: { select: COVER_SELECT } },
      });

      await this.audit.recordBy(tx, by, {
        action: 'update',
        entityType: 'property',
        entityId: id,
        summary: `Updated cover photo for ${updated.name}`,
        after: { coverFileId: stored.id },
      });

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [id]);
      return this.toView(tenant.orgId, updated, snapshot.byProperty.get(id));
    });

    if (oldCoverKey) await this.files.removeStored(oldCoverKey);
    return view;
  }

  async removeCover(tenant: TenantContext, id: string, by: Performer): Promise<PropertyView> {
    let oldCoverKey: string | undefined;

    const view = await runInContext(this.prisma, tenant, async (tx) => {
      const existing = await this.findOrThrow(tx, id);
      if (existing.status === 'archived') throw new ConflictException(ARCHIVED_MESSAGE);

      oldCoverKey = existing.coverFile?.storageKey;
      const hadCover = Boolean(existing.coverFileId || existing.coverPreset);
      const updated = await tx.property.update({
        where: { id },
        data: { coverFileId: null, coverPreset: null },
        include: { coverFile: { select: COVER_SELECT } },
      });

      if (hadCover) {
        await this.audit.recordBy(tx, by, {
          action: 'update',
          entityType: 'property',
          entityId: id,
          summary: `Removed cover photo for ${updated.name}`,
        });
      }

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [id]);
      return this.toView(tenant.orgId, updated, snapshot.byProperty.get(id));
    });

    if (oldCoverKey) await this.files.removeStored(oldCoverKey);
    return view;
  }

  private async findOrThrow(tx: Prisma.TransactionClient, id: string): Promise<PropertyWithCover> {
    const property = await tx.property.findUnique({ where: { id }, include: { coverFile: { select: COVER_SELECT } } });
    if (!property) throw new NotFoundException('Property not found');
    return property;
  }

  private async assertActiveManager(tx: Prisma.TransactionClient, orgId: string, managerId: string): Promise<void> {
    const user = await tx.user.findFirst({ where: { id: managerId, orgId }, select: { status: true } });
    if (!user || user.status !== 'active') {
      const message = 'Choose an active team member.';
      throw new BadRequestException({ message, errorSources: [{ path: 'managerId', message }] });
    }
  }

  private async assertUniqueReference(tx: Prisma.TransactionClient, orgId: string, reference: string, selfId?: string): Promise<string> {
    const collision = await tx.property.findFirst({
      where: { orgId, reference: { equals: reference, mode: 'insensitive' }, ...(selfId ? { id: { not: selfId } } : {}) },
      select: { id: true },
    });
    if (collision) {
      throw new BadRequestException({ message: DUPLICATE_REF, errorSources: [{ path: 'reference', message: DUPLICATE_REF }] });
    }
    return reference;
  }

  private async nextReference(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
    for (;;) {
      const counter = await tx.orgCounter.upsert({
        where: { orgId_name: { orgId, name: 'property' } },
        create: { orgId, name: 'property', value: 1 },
        update: { value: { increment: 1 } },
        select: { value: true },
      });
      const candidate = `REF-${String(counter.value).padStart(3, '0')}`;
      const taken = await tx.property.findFirst({
        where: { orgId, reference: { equals: candidate, mode: 'insensitive' } },
        select: { id: true },
      });
      if (!taken) return candidate;
    }
  }

  private rethrowDuplicateRef(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new BadRequestException({ message: DUPLICATE_REF, errorSources: [{ path: 'reference', message: DUPLICATE_REF }] });
    }
    throw error;
  }

  private async seedRequirementsForType(
    tx: Prisma.TransactionClient,
    orgId: string,
    propertyId: string,
    type: PropertyType,
  ): Promise<void> {
    const types = await tx.complianceType.findMany({
      where: { active: true, OR: [{ orgId: null }, { orgId }], applicableTo: { has: type } },
      select: { id: true },
    });
    if (types.length === 0) return;
    await tx.propertyRequirement.createMany({
      data: types.map((t) => ({ orgId, propertyId, complianceTypeId: t.id, applicability: 'applicable' as const })),
      skipDuplicates: true,
    });
  }

  private toView(orgId: string, row: PropertyWithCover, evaluated?: EvaluatedProperty): PropertyView {
    let coverImageUrl: string | undefined;
    if (row.coverFile && row.coverFile.scanStatus === 'clean') {
      coverImageUrl = this.files.signDownload(orgId, row.coverFile, { disposition: 'inline' }).url;
    } else if (row.coverPreset) {
      coverImageUrl = row.coverPreset;
    }

    return {
      _id: row.id,
      orgId: row.orgId,
      reference: row.reference,
      name: row.name,
      address: {
        line1: row.addressLine1,
        ...(row.addressLine2 ? { line2: row.addressLine2 } : {}),
        city: row.city,
        postcode: row.postcode,
      },
      type: row.type,
      ...(row.units !== null ? { units: row.units } : {}),
      ...(row.floors !== null ? { floors: row.floors } : {}),
      ...(row.managerId ? { managerId: row.managerId } : {}),
      contacts: asContacts(row.contacts),
      ...(coverImageUrl ? { coverImageUrl } : {}),
      status: row.status,
      ragStatus: evaluated?.ragStatus ?? 'green',
      counts: evaluated?.counts ?? {
        certificates: 0,
        overdue: 0,
        dueSoon: 0,
        missing: 0,
        openActions: 0,
        overdueActions: 0,
        urgentActions: 0,
      },
      ...(evaluated?.nextDue ? { nextDue: evaluated.nextDue } : {}),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private auditedFields(row: Property): Record<string, unknown> {
    return {
      reference: row.reference,
      name: row.name,
      address: { line1: row.addressLine1, line2: row.addressLine2, city: row.city, postcode: row.postcode },
      type: row.type,
      units: row.units,
      floors: row.floors,
      managerId: row.managerId,
      contacts: row.contacts,
      coverPreset: row.coverPreset,
      coverFileId: row.coverFileId,
    };
  }
}
