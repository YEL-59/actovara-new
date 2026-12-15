import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import {
  calendarDay,
  computeGauges,
  daysUntil,
  evaluateProperty,
  evaluateRequirement,
  EvaluatedProperty,
  EvaluatedRequirement,
  isActionOverdue,
  PortfolioGauges,
  StatusActionInput,
  StatusRequirementInput,
  StatusTypeInput,
} from './status.engine';

export interface PropertyStatusSnapshot extends EvaluatedProperty {
  requirements: Map<string, EvaluatedRequirement>;
}

/**
 * Shared read-only compliance status and RAG engine (task 4.3).
 * Exposes both pure evaluation helpers and a batched transaction loader for properties/dashboard/reports.
 */
@Injectable()
export class StatusService {
  readonly calendarDay = calendarDay;
  readonly daysUntil = daysUntil;
  readonly evaluateRequirement = evaluateRequirement;
  readonly isActionOverdue = isActionOverdue;
  readonly evaluateProperty = evaluateProperty;
  readonly computeGauges = computeGauges;

  /**
   * Loads organisation settings, requirements, current certificates, and actions inside `tx`
   * to compute status, RAG, counts, `nextDue`, and portfolio gauges in one consistent snapshot.
   */
  async snapshotForProperties(
    tx: Prisma.TransactionClient,
    orgId: string,
    propertyIds?: string[],
    now: Date = new Date(),
  ): Promise<{
    dueSoonDays: number;
    timezone: string;
    byProperty: Map<string, PropertyStatusSnapshot>;
    gauges: PortfolioGauges;
  }> {
    const org = await tx.organisation.findUniqueOrThrow({
      where: { id: orgId },
      select: { dueSoonDays: true, timezone: true },
    });

    const whereProp = propertyIds ? { orgId, propertyId: { in: propertyIds } } : { orgId };
    const [types, reqs, currentCerts, actions] = await Promise.all([
      tx.complianceType.findMany({
        where: { OR: [{ orgId: null }, { orgId }] },
        select: { id: true, name: true, storeOnly: true, affectsRag: true },
      }),
      tx.propertyRequirement.findMany({
        where: whereProp,
        select: { id: true, propertyId: true, complianceTypeId: true, applicability: true },
      }),
      tx.certificate.findMany({
        where: { ...whereProp, isCurrent: true },
        select: { id: true, requirementId: true, propertyId: true, expiryDate: true },
      }),
      tx.action.findMany({
        where: whereProp,
        select: { propertyId: true, status: true, priority: true, dueDate: true },
      }),
    ]);

    const typesById = new Map<string, StatusTypeInput>(types.map((t) => [t.id, t]));
    const certByReq = new Map(currentCerts.map((c) => [c.requirementId, c]));

    const evaluatedReqs: Array<StatusRequirementInput & EvaluatedRequirement> = reqs.map((req) => {
      const cert = certByReq.get(req.id) ?? null;
      const input: StatusRequirementInput = { ...req, currentCertificate: cert };
      return { ...input, ...evaluateRequirement(input, typesById.get(req.complianceTypeId), org.dueSoonDays, org.timezone, now) };
    });

    const allPropIds = new Set<string>(propertyIds ?? []);
    for (const r of evaluatedReqs) allPropIds.add(r.propertyId);
    for (const a of actions) allPropIds.add(a.propertyId);
    for (const c of currentCerts) allPropIds.add(c.propertyId);

    const byProperty = new Map<string, PropertyStatusSnapshot>();
    for (const propertyId of allPropIds) {
      const propReqs = evaluatedReqs.filter((r) => r.propertyId === propertyId);
      const propActions: StatusActionInput[] = actions.filter((a) => a.propertyId === propertyId);
      const certCount = currentCerts.filter((c) => c.propertyId === propertyId).length;
      const evaluated = evaluateProperty({
        requirements: propReqs,
        typesById,
        actions: propActions,
        currentCertificateCount: certCount,
        timezone: org.timezone,
        now,
      });
      byProperty.set(propertyId, {
        ...evaluated,
        requirements: new Map(propReqs.map((r) => [r.id, { status: r.status, nextDueDate: r.nextDueDate }])),
      });
    }

    return {
      dueSoonDays: org.dueSoonDays,
      timezone: org.timezone,
      byProperty,
      gauges: computeGauges({ requirements: evaluatedReqs, typesById, actions }),
    };
  }
}
