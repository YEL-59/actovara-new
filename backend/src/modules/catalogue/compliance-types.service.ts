import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BackgroundTasks } from '../../common/background';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, PropertyType } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { todayInTimezone } from '../status/status.engine';
import { ComplianceTypeView, complianceTypeView, ComplianceTypeWithLegislation, WITH_LEGISLATION } from './compliance-type.view';
import { CreateComplianceTypeDto, UpdateComplianceTypeDto } from './compliance-types.dto';

const CODE_USED = 'That code is already used.';

const addedToMessage = (n: number) => (n ? ` and added to ${n} propert${n === 1 ? 'y' : 'ies'}` : '');

const audited = (row: ComplianceTypeWithLegislation): Record<string, unknown> => ({
  name: row.name,
  category: row.category,
  applicableTo: row.applicableTo,
  defaultRenewalMonths: row.defaultRenewalMonths,
  storeOnly: row.storeOnly,
  affectsRag: row.affectsRag,
  active: row.active,
  sortOrder: row.sortOrder,
  legislationVersion: row.legislationRefs.at(-1)?.version ?? null,
});

/**
 * Document types: global (platform) and organisation ones, with versioned legislation text. Creating,
 * widening or reactivating a type attaches it to matching properties; requirements are never removed
 * (docs/08, section 5; task 4.5).
 */
@Injectable()
export class ComplianceTypesService {
  private readonly logger = new Logger('Catalogue');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly background: BackgroundTasks,
  ) {}

  async list(context: DbContext, active?: boolean): Promise<ComplianceTypeView[]> {
    return runInContext(this.prisma, context, async (tx) => {
      const rows = await tx.complianceType.findMany({
        where: {
          OR: context.scope === 'tenant' ? [{ orgId: null }, { orgId: context.orgId }] : [{ orgId: null }],
          ...(active === undefined ? {} : { active }),
        },
        include: WITH_LEGISLATION,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      });
      return rows.map(complianceTypeView);
    });
  }

  async create(context: DbContext, input: CreateComplianceTypeDto, by: Performer) {
    const orgId = context.scope === 'tenant' ? context.orgId : null;
    const code = input.code.toUpperCase();

    const result = await runInContext(this.prisma, context, async (tx) => {
      const taken = await tx.complianceType.findFirst({
        where: { code: { equals: code, mode: 'insensitive' }, OR: [{ orgId: null }, { orgId }] },
        select: { id: true },
      });
      if (taken) this.codeUsed();
      // The platform cannot see organisations' own types, so the database answers yes or no.
      if (!orgId) {
        const [row] = await tx.$queryRaw<{ used: boolean }[]>`SELECT org_type_code_exists(${code}) AS used`;
        if (row.used) this.codeUsed();
      }

      const sortOrder = input.sortOrder ?? (await tx.complianceType.count()) + 1;
      let id: string;
      try {
        ({ id } = await tx.complianceType.create({
          data: {
            orgId,
            name: input.name,
            code,
            category: input.category || 'Other',
            applicableTo: input.applicableTo,
            storeOnly: input.storeOnly,
            defaultRenewalMonths: input.storeOnly ? null : (input.defaultRenewalMonths ?? null),
            affectsRag: input.affectsRag ?? true,
            sortOrder,
          },
          select: { id: true },
        }));
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') this.codeUsed();
        throw error;
      }

      if (input.legislation) await this.addLegislation(tx, id, orgId, 1, input.legislation, by);
      const row = await this.findOrThrow(tx, id);
      const added = orgId ? await this.attach(tx, orgId, row) : 0;

      await this.audit.recordBy(tx, by, {
        action: 'create',
        entityType: 'compliance_type',
        entityId: id,
        summary: `Added document type ${row.name}${addedToMessage(added)}`,
        after: { code: row.code, ...audited(row) },
      });
      return { row, added };
    });

    if (!orgId) this.attachGlobalLater(result.row.id);
    return { view: complianceTypeView(result.row), message: `Document type added${addedToMessage(result.added)}` };
  }

  async update(context: DbContext, id: string, input: UpdateComplianceTypeDto, by: Performer) {
    const orgId = context.scope === 'tenant' ? context.orgId : null;

    const result = await runInContext(this.prisma, context, async (tx) => {
      // Two edits of one type must not pick the same legislation version.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const existing = await this.findOrThrow(tx, id);
      if (existing.orgId !== orgId) {
        throw new ForbiddenException('Global document types are managed by the platform administrator.');
      }

      const storeOnly = input.storeOnly ?? existing.storeOnly;
      await tx.complianceType.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.category !== undefined ? { category: input.category || 'Other' } : {}),
          ...(input.applicableTo !== undefined ? { applicableTo: input.applicableTo } : {}),
          ...(input.storeOnly !== undefined ? { storeOnly } : {}),
          ...(storeOnly
            ? { defaultRenewalMonths: null }
            : input.defaultRenewalMonths !== undefined
              ? { defaultRenewalMonths: input.defaultRenewalMonths }
              : {}),
          ...(input.affectsRag !== undefined ? { affectsRag: input.affectsRag } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });

      const latest = existing.legislationRefs.at(-1);
      if (input.legislation && input.legislation !== latest?.text) {
        await this.addLegislation(tx, id, orgId, (latest?.version ?? 0) + 1, input.legislation, by);
      }

      const row = await this.findOrThrow(tx, id);
      const attaches = input.applicableTo !== undefined || input.active === true;
      const added = orgId && attaches ? await this.attach(tx, orgId, row) : 0;

      const diff = changes(audited(existing), audited(row));
      if (diff) {
        await this.audit.recordBy(tx, by, {
          action: 'update',
          entityType: 'compliance_type',
          entityId: id,
          summary: `Updated document type ${row.name}${addedToMessage(added)}`,
          ...diff,
        });
      }
      return { row, added, attaches };
    });

    if (!orgId && result.attaches) this.attachGlobalLater(id);
    return { view: complianceTypeView(result.row), message: `Document type updated${addedToMessage(result.added)}` };
  }

  /** Adds the requirement to every property of this organisation that the type applies to and lacks. */
  private async attach(tx: Prisma.TransactionClient, orgId: string, type: ComplianceTypeWithLegislation): Promise<number> {
    if (!type.active) return 0;
    const properties = await tx.property.findMany({
      where: { orgId, type: { in: type.applicableTo as PropertyType[] } },
      select: { id: true },
    });
    if (!properties.length) return 0;
    const { count } = await tx.propertyRequirement.createMany({
      data: properties.map((p) => ({ orgId, propertyId: p.id, complianceTypeId: type.id, applicability: 'applicable' as const })),
      skipDuplicates: true,
    });
    return count;
  }

  /**
   * A global type reaches every organisation, one tenant transaction each (the platform context cannot
   * see customer properties). Runs after the response; repeating it is harmless.
   */
  private attachGlobalLater(typeId: string): void {
    this.background.run('attach-global-compliance-type', async () => {
      const orgs = await runInContext(this.prisma, { scope: 'platform' }, (tx) => tx.organisation.findMany({ select: { id: true } }));
      for (const org of orgs) {
        try {
          await runInContext(this.prisma, { scope: 'tenant', orgId: org.id }, async (tx) => {
            const type = await tx.complianceType.findUnique({ where: { id: typeId }, include: WITH_LEGISLATION });
            if (type) await this.attach(tx, org.id, type);
          });
        } catch (error) {
          this.logger.error({ orgId: org.id, typeId, err: error }, 'Could not attach a global document type');
        }
      }
    });
  }

  private async addLegislation(
    tx: Prisma.TransactionClient,
    complianceTypeId: string,
    orgId: string | null,
    version: number,
    text: string,
    by: Performer,
  ): Promise<void> {
    const editor = await tx.user.findUniqueOrThrow({ where: { id: by.userId }, select: { name: true } });
    await tx.legislationRef.createMany({
      data: [{ complianceTypeId, orgId, version, text, effectiveFrom: new Date(todayInTimezone()), editedBy: editor.name }],
    });
  }

  private async findOrThrow(tx: Prisma.TransactionClient, id: string): Promise<ComplianceTypeWithLegislation> {
    const row = await tx.complianceType.findUnique({ where: { id }, include: WITH_LEGISLATION });
    if (!row) throw new NotFoundException('Document type not found');
    return row;
  }

  private codeUsed(): never {
    throw new BadRequestException({ message: CODE_USED, errorSources: [{ path: 'code', message: CODE_USED }] });
  }
}
