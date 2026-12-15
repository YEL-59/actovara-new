import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { PropertyRequirement } from '../../generated/prisma/client';
import { AuditService, changes, Performer } from '../audit/audit.service';
import { CertificateRecord, certificateRecord } from '../certificates/certificate.view';
import type { EvaluatedRequirement } from '../status/status.engine';
import { StatusService } from '../status/status.service';
import { ComplianceTypeView, complianceTypeView, WITH_LEGISLATION } from './compliance-type.view';
import { UpdateRequirementDto } from './requirements.dto';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export interface RequirementRecord {
  _id: string;
  propertyId: string;
  complianceTypeId: string;
  applicability: PropertyRequirement['applicability'];
  naReason?: string;
  renewalMonthsOverride?: number;
  currentCertificateId?: string;
  status: EvaluatedRequirement['status'];
  nextDueDate?: string;
}

export interface RequirementView extends RequirementRecord {
  complianceType: ComplianceTypeView;
  currentCertificate?: CertificateRecord;
}

const REASON_MESSAGE = 'Give a reason why this does not apply.';

function record(row: PropertyRequirement, evaluated: EvaluatedRequirement, currentCertificateId?: string): RequirementRecord {
  return {
    _id: row.id,
    propertyId: row.propertyId,
    complianceTypeId: row.complianceTypeId,
    applicability: row.applicability,
    ...(row.naReason ? { naReason: row.naReason } : {}),
    ...(row.renewalMonthsOverride !== null ? { renewalMonthsOverride: row.renewalMonthsOverride } : {}),
    ...(currentCertificateId ? { currentCertificateId } : {}),
    status: evaluated.status,
    ...(evaluated.nextDueDate ? { nextDueDate: evaluated.nextDueDate } : {}),
  };
}

/** What each property must hold: applicability and renewal override (docs/08, section 5; task 4.6). */
@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly status: StatusService,
    private readonly audit: AuditService,
  ) {}

  async listForProperty(tenant: TenantContext, propertyId: string): Promise<RequirementView[]> {
    return runInContext(this.prisma, tenant, async (tx) => {
      const property = await tx.property.findUnique({ where: { id: propertyId }, select: { id: true } });
      if (!property) throw new NotFoundException('Property not found');

      const rows = await tx.propertyRequirement.findMany({
        where: { propertyId },
        include: {
          complianceType: { include: WITH_LEGISLATION },
          certificates: { where: { isCurrent: true }, include: { file: true } },
        },
        orderBy: [{ complianceType: { sortOrder: 'asc' } }, { complianceType: { name: 'asc' } }],
      });
      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [propertyId]);
      const evaluated = snapshot.byProperty.get(propertyId)?.requirements;

      return rows.map((row) => {
        const current = row.certificates[0];
        return {
          ...record(row, evaluated!.get(row.id)!, current?.id),
          complianceType: complianceTypeView(row.complianceType),
          ...(current ? { currentCertificate: certificateRecord(current) } : {}),
        };
      });
    });
  }

  /** The override applies to expiry dates calculated from now on; stored certificate versions never change. */
  async update(tenant: TenantContext, id: string, input: UpdateRequirementDto, by: Performer): Promise<RequirementRecord> {
    const notApplicable = input.applicability === 'not_applicable';
    if (notApplicable && !input.naReason) {
      throw new BadRequestException({ message: REASON_MESSAGE, errorSources: [{ path: 'naReason', message: REASON_MESSAGE }] });
    }

    return runInContext(this.prisma, tenant, async (tx) => {
      const existing = await tx.propertyRequirement.findUnique({
        where: { id },
        include: { property: { select: { status: true } }, complianceType: { select: { name: true } } },
      });
      if (!existing) throw new NotFoundException('Requirement not found');
      if (existing.property.status === 'archived') {
        throw new ConflictException('This property is archived. Restore it before making changes.');
      }

      const updated = await tx.propertyRequirement.update({
        where: { id },
        data: {
          applicability: input.applicability,
          naReason: notApplicable ? input.naReason : null,
          ...(input.renewalMonthsOverride !== undefined ? { renewalMonthsOverride: input.renewalMonthsOverride } : {}),
        },
      });

      const audited = (row: PropertyRequirement) => ({
        applicability: row.applicability,
        naReason: row.naReason,
        renewalMonthsOverride: row.renewalMonthsOverride,
      });
      const diff = changes(audited(existing), audited(updated));
      if (diff) {
        await this.audit.recordBy(tx, by, {
          action: 'update',
          entityType: 'property',
          entityId: updated.propertyId,
          summary: `${existing.complianceType.name} requirement updated: ${notApplicable ? 'not applicable' : 'applicable'}`,
          ...diff,
        });
      }

      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, [updated.propertyId]);
      const current = await tx.certificate.findFirst({ where: { requirementId: id, isCurrent: true }, select: { id: true } });
      return record(updated, snapshot.byProperty.get(updated.propertyId)!.requirements.get(id)!, current?.id);
    });
  }
}
