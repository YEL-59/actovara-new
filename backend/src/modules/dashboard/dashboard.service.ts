import { Injectable } from '@nestjs/common';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import { ActionsService } from '../actions/actions.service';
import { PropertiesService } from '../properties/properties.service';
import { affectsRag, RequirementStatus } from '../status/status.engine';
import { StatusService } from '../status/status.service';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const URGENT: Partial<Record<RequirementStatus, number>> = { overdue: 0, missing: 1, due_soon: 2 };
const ALL = 1_000_000;

/**
 * The portfolio at a glance, over active properties only. It reports what is recorded; it says nothing
 * about legal compliance (docs/08, section 9; task 6.1).
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly properties: PropertiesService,
    private readonly actions: ActionsService,
    private readonly status: StatusService,
  ) {}

  async get(tenant: TenantContext, propertyId?: string) {
    if (propertyId) await this.properties.get(tenant, propertyId); // 404 for unknown or another organisation's
    const all = (await this.properties.list(tenant, { limit: ALL })).items;
    const properties = propertyId ? all.filter((p) => p._id === propertyId) : all;
    const ids = properties.map((p) => p._id);
    const names = new Map(properties.map((p) => [p._id, p.name]));

    const open = (await this.actions.list(tenant, { status: 'not_closed', limit: ALL, ...(propertyId ? { propertyId } : {}) })).items.filter((a) =>
      names.has(a.propertyId),
    );

    const { gauges, urgentRequirements } = await runInContext(this.prisma, tenant, async (tx) => {
      const snapshot = await this.status.snapshotForProperties(tx, tenant.orgId, ids);
      const rows = await tx.propertyRequirement.findMany({
        where: { orgId: tenant.orgId, propertyId: { in: ids }, applicability: 'applicable' },
        include: {
          complianceType: { select: { name: true, affectsRag: true } },
          certificates: { where: { isCurrent: true }, select: { id: true } },
        },
      });
      const urgent = rows
        .flatMap((row) => {
          const evaluated = snapshot.byProperty.get(row.propertyId)?.requirements.get(row.id);
          if (!evaluated || URGENT[evaluated.status] === undefined || !affectsRag(row.complianceType)) return [];
          return [
            {
              _id: row.id,
              propertyId: row.propertyId,
              complianceTypeId: row.complianceTypeId,
              applicability: row.applicability,
              ...(row.renewalMonthsOverride !== null ? { renewalMonthsOverride: row.renewalMonthsOverride } : {}),
              ...(row.certificates[0] ? { currentCertificateId: row.certificates[0].id } : {}),
              status: evaluated.status,
              ...(evaluated.nextDueDate ? { nextDueDate: evaluated.nextDueDate } : {}),
              propertyName: names.get(row.propertyId)!,
              complianceTypeName: row.complianceType.name,
            },
          ];
        })
        .sort(
          (a, b) =>
            URGENT[a.status]! - URGENT[b.status]! ||
            (a.nextDueDate ?? '').localeCompare(b.nextDueDate ?? '') ||
            a.propertyName.localeCompare(b.propertyName, 'en-GB'),
        );
      return { gauges: snapshot.gauges, urgentRequirements: urgent };
    });

    return {
      gauges: { overall: gauges.overall, certificatesInDate: gauges.certificatesInDate, actionsClosed: gauges.actionsClosed },
      kpis: {
        certificatesInDate: gauges.inDateCount,
        overdueItems: urgentRequirements.filter((r) => r.status === 'overdue').length + open.filter((a) => a.isOverdue).length,
        openActions: open.length,
        totalProperties: properties.length,
      },
      urgentRequirements,
      openActions: open,
      properties,
      lastUpdated: new Date().toISOString(),
    };
  }
}
