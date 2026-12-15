import type { PropertyType, Role } from '../../generated/prisma/client';

/** Fictitious demo data: reserved `.example` addresses and Ofcom drama-range phone numbers. */
export const DEMO_ORG = {
  id: '0d3a0000-0000-4000-8000-000000000001',
  name: 'Demo Lettings Ltd',
  legalName: 'Demo Lettings Limited',
  email: 'office@demolettings.example',
  phone: '0161 496 0000',
  addressLine1: '100 Example Street',
  city: 'Manchester',
  postcode: 'M1 1AA',
  dueSoonDays: 60,
  seatLimit: 10,
  reminderRecipients: ['hannah.clarke@demolettings.example'],
};

export interface DemoUser {
  key: 'platform' | 'admin' | 'james' | 'olivia';
  name: string;
  email: string;
  role: Role;
  jobTitle: string;
}

export const DEMO_USERS: DemoUser[] = [
  { key: 'platform', name: 'Daniel Hughes', email: 'daniel@actovara.example', role: 'platform_admin', jobTitle: 'Actovara Support' },
  { key: 'admin', name: 'Hannah Clarke', email: 'hannah.clarke@demolettings.example', role: 'org_admin', jobTitle: 'Compliance Director' },
  { key: 'james', name: 'James Patel', email: 'james.patel@demolettings.example', role: 'manager', jobTitle: 'Property Manager' },
  { key: 'olivia', name: 'Olivia Bennett', email: 'olivia.bennett@demolettings.example', role: 'manager', jobTitle: 'Facilities Manager' },
];

/** Organisation document types: stored against properties without affecting RAG. */
export const DEMO_ORG_TYPES = [
  { code: 'INS', name: 'Buildings Insurance Policy', category: 'Insurance', applicableTo: ['residential', 'hmo', 'commercial', 'mixed'] as PropertyType[], storeOnly: false, legislation: null },
  { code: 'TDP', name: 'Tenancy Deposit Protection Certificate', category: 'Tenancy', applicableTo: ['residential', 'hmo'] as PropertyType[], storeOnly: true, legislation: 'Housing Act 2004, sections 212 to 215 (tenancy deposit schemes)' },
];

export interface DemoProperty {
  reference: string;
  name: string;
  slug: string;
  type: PropertyType;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postcode: string;
  units: number;
  floors: number;
  manager: 'james' | 'olivia';
  contact: { name: string; role: string; email?: string; phone: string };
  notApplicable?: Record<string, string>;
}

export const DEMO_PROPERTIES: DemoProperty[] = [
  { reference: 'REF-001', name: 'Brookfield House', slug: 'brookfield-house', type: 'residential', addressLine1: '12 Brookfield Road', city: 'Manchester', postcode: 'M14 6TP', units: 18, floors: 5, manager: 'james', contact: { name: 'Mark Ellis', role: 'Caretaker', phone: '07700 900112' } },
  { reference: 'REF-002', name: 'Maple Court', slug: 'maple-court', type: 'hmo', addressLine1: '45 Maple Avenue', city: 'Leeds', postcode: 'LS6 3QH', units: 7, floors: 3, manager: 'james', contact: { name: 'Sophie Turner', role: 'Letting agent', email: 'lettings@maplecourt.example', phone: '07700 900245' } },
  { reference: 'REF-003', name: 'Riverside Business Park', slug: 'riverside-business-park', type: 'commercial', addressLine1: 'Units 1–4, Riverside Way', city: 'Bristol', postcode: 'BS1 6DF', units: 4, floors: 3, manager: 'olivia', contact: { name: 'Gareth Lloyd', role: 'Site manager', phone: '07700 900318' } },
  { reference: 'REF-004', name: 'Wellington Court', slug: 'wellington-court', type: 'residential', addressLine1: '22 Wellington Street', city: 'Birmingham', postcode: 'B1 2RT', units: 24, floors: 6, manager: 'james', contact: { name: 'Aisha Khan', role: 'Block manager', phone: '07700 900427' } },
  { reference: 'REF-005', name: 'Oakfield House', slug: 'oakfield-house', type: 'hmo', addressLine1: '8 Oakfield Road', city: 'Nottingham', postcode: 'NG3 5JL', units: 6, floors: 3, manager: 'olivia', contact: { name: 'Tom Riley', role: 'Handyman', phone: '07700 900533' } },
  { reference: 'REF-006', name: 'Hillside Works', slug: 'hillside-works', type: 'commercial', addressLine1: 'Hillside Lane', city: 'Sheffield', postcode: 'S9 4AB', units: 2, floors: 2, manager: 'olivia', contact: { name: 'Neil Graham', role: 'Operations lead', phone: '07700 900641' }, notApplicable: { GAS: 'No gas supply to the building (electric heating only).' } },
  { reference: 'REF-007', name: 'Elm House', slug: 'elm-house', type: 'residential', addressLine1: '3 Elm Grove', city: 'Leeds', postcode: 'LS2 9JT', units: 8, floors: 4, manager: 'james', contact: { name: 'Rachel Moore', role: 'Resident liaison', phone: '07700 900759' } },
  { reference: 'REF-008', name: 'Westpark Business Centre', slug: 'westpark-business-centre', type: 'mixed', addressLine1: 'Westpark Road', addressLine2: 'Buildings 1–3', city: 'Manchester', postcode: 'M17 1WP', units: 3, floors: 4, manager: 'olivia', contact: { name: 'Chris Walker', role: 'Facilities coordinator', email: 'facilities@westpark.example', phone: '07700 900864' } },
];
