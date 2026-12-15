import type { PropertyType } from '../../generated/prisma/client';

/**
 * Global document types, matching the frontend catalogue (`frontend/src/mocks/seed.ts`).
 * Right to Rent is excluded from the MVP. Selective Licence is added only if the client asks.
 * No penalty amounts are recorded.
 */
export interface CatalogueType {
  code: string;
  name: string;
  category: string;
  applicableTo: PropertyType[];
  months: number | null;
  storeOnly: boolean;
  legislation: string;
}

const ALL: PropertyType[] = ['residential', 'hmo', 'commercial', 'mixed'];

const type = (code: string, name: string, category: string, applicableTo: PropertyType[], months: number | null, storeOnly: boolean, legislation: string): CatalogueType =>
  ({ code, name, category, applicableTo, months, storeOnly, legislation });

export const GLOBAL_TYPES: CatalogueType[] = [
  type('FRA', 'Fire Risk Assessment (FRA)', 'Fire safety', ALL, 12, false, 'Regulatory Reform (Fire Safety) Order 2005; Fire Safety (England) Regulations 2022'),
  type('EICR', 'Electrical Installation (EICR)', 'Electrical', ALL, 60, false, 'Electrical Safety Standards in the Private Rented Sector (England) Regulations 2020; BS 7671'),
  type('GAS', 'Gas Safety Certificate', 'Gas', ALL, 12, false, 'Gas Safety (Installation and Use) Regulations 1998'),
  type('ELT', 'Emergency Lighting Test', 'Fire safety', ['hmo', 'commercial', 'mixed'], 12, false, 'BS 5266-1 (annual full-duration test)'),
  type('FAS', 'Fire Alarm Service', 'Fire safety', ['hmo', 'commercial', 'mixed'], 6, false, 'BS 5839-1 / BS 5839-6 periodic inspection and servicing'),
  type('FDI', 'Fire Door Inspection', 'Fire safety', ALL, 6, false, 'Fire Safety (England) Regulations 2022 (communal fire doors)'),
  type('LRA', 'Legionella Risk Assessment', 'Water hygiene', ALL, 24, false, 'Health and Safety at Work etc. Act 1974; HSE ACoP L8'),
  type('ASB', 'Asbestos Survey', 'Asbestos', ['commercial', 'mixed'], null, true, 'Control of Asbestos Regulations 2012 (duty to manage)'),
  type('EPC', 'Energy Performance Certificate (EPC)', 'Energy', ALL, 120, false, 'Energy Performance of Buildings (England and Wales) Regulations 2012'),
  type('PAT', 'Portable Appliance Testing (PAT)', 'Electrical', ['hmo', 'commercial'], 12, false, 'Electricity at Work Regulations 1989'),
  type('HMO', 'HMO Licence', 'Licensing', ['hmo'], 60, false, 'Housing Act 2004, Part 2'),
  type('LOLER', 'Lift Thorough Examination (LOLER)', 'Lifts', ['commercial', 'mixed'], 6, false, 'Lifting Operations and Lifting Equipment Regulations 1998'),
];
