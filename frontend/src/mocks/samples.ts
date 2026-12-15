/** Sample files offered by the import wizard in demo mode. */
export const SAMPLE_PROPERTY_CSV = [
  'Reference,Property Name,Address Line 1,City,Postcode,Property Type,Units,Floors',
  'PROP-010,Cedar Mews,18 Cedar Way,Manchester,M4 5AA,residential,6,3',
  'PROP-011,Harbour View,42 Dock Road,Bristol,BS1 5AB,hmo,8,4',
  'PROP-001,Brookfield House Duplicate,14 Station Road,London,SW1A 1AA,residential,12,4',
  'PROP-012,Invalid Postcode Row,9 High Street,Leeds,NOT-A-PC,commercial,2,1',
].join('\n');

export const SAMPLE_CERTIFICATE_CSV = [
  'Property Ref,Compliance Code,Issue Date,Expiry Date,Notes',
  'PROP-001,FRA,15/11/2026,15/11/2027,Annual FRA inspection imported via CSV',
  'PROP-002,GAS,01/11/2026,,Calculated expiry from Gas Safety rule',
  'PROP-099,EICR,10/11/2026,10/11/2031,Unknown property reference',
  'PROP-003,EICR,2026-11-10,2031-11-10,Wrong date format for dd/mm/yyyy',
].join('\n');
