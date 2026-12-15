import type { ComplianceType, LegislationRef, PropertyType } from '../../generated/prisma/client';

export type ComplianceTypeWithLegislation = ComplianceType & { legislationRefs: LegislationRef[] };

export interface ComplianceTypeView {
  _id: string;
  orgId: string | null;
  name: string;
  code: string;
  category: string;
  applicableTo: PropertyType[];
  defaultRenewalMonths: number | null;
  storeOnly: boolean;
  affectsRag: boolean;
  legislationRefs: { version: number; text: string; effectiveFrom: string; editedBy: string }[];
  sortOrder: number;
  active: boolean;
}

export const WITH_LEGISLATION = { legislationRefs: { orderBy: { version: 'asc' } } } as const;

export function complianceTypeView(row: ComplianceTypeWithLegislation): ComplianceTypeView {
  return {
    _id: row.id,
    orgId: row.orgId,
    name: row.name,
    code: row.code,
    category: row.category,
    applicableTo: row.applicableTo as PropertyType[],
    defaultRenewalMonths: row.defaultRenewalMonths,
    storeOnly: row.storeOnly,
    affectsRag: row.affectsRag,
    legislationRefs: row.legislationRefs.map((l) => ({
      version: l.version,
      text: l.text,
      effectiveFrom: l.effectiveFrom.toISOString().slice(0, 10),
      editedBy: l.editedBy,
    })),
    sortOrder: row.sortOrder,
    active: row.active,
  };
}
