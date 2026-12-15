/** CSV reading and the column and date rules of the import screens (matching `frontend/src/mocks/imports.ts`). */

export type ImportKind = 'properties' | 'certificates';
export type DateFormat = 'dd/mm/yyyy' | 'yyyy-mm-dd' | 'dd Mon yyyy';
export const DATE_FORMATS: DateFormat[] = ['dd/mm/yyyy', 'yyyy-mm-dd', 'dd Mon yyyy'];

/** RFC 4180 style: quoted fields, doubled quotes, line breaks inside quotes. Blank lines are ignored. */
export function parseCsv(text: string): { columns: string[]; records: Record<string, string>[] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const endField = () => {
    row.push(field.trim());
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some((cell) => cell !== '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') endField();
    else if (ch === '\n') endRow();
    else field += ch;
  }
  endRow();

  if (!rows.length) return { columns: [], records: [] };
  const columns = rows[0].map((c, i) => c || `Column ${i + 1}`);
  const records = rows.slice(1).map((cells) => Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ''])));
  return { columns, records };
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** Returns `YYYY-MM-DD`, or null when the text is not a real date in the chosen format. */
export function parseImportDate(raw: string, format: DateFormat): string | null {
  const value = raw.trim();
  let parts: [number, number, number] | null = null;
  if (format === 'yyyy-mm-dd') {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
    if (m) parts = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if (format === 'dd/mm/yyyy') {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (m) parts = [Number(m[3]), Number(m[2]), Number(m[1])];
  } else {
    const m = /^(\d{1,2})\s+([A-Za-z]{3,4})\s+(\d{4})$/.exec(value);
    if (m) parts = [Number(m[3]), MONTHS[m[2].toLowerCase()] ?? 0, Number(m[1])];
  }
  if (!parts) return null;
  const [y, m, d] = parts;
  if (y < 1950 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

interface Field {
  key: string;
  synonyms: string[];
}

export const FIELDS: Record<ImportKind, Field[]> = {
  properties: [
    { key: 'reference', synonyms: ['reference', 'ref', 'property ref', 'code'] },
    { key: 'name', synonyms: ['name', 'property name', 'property', 'building', 'title'] },
    { key: 'line1', synonyms: ['line1', 'address', 'address 1', 'address line 1', 'street'] },
    { key: 'line2', synonyms: ['line2', 'address 2', 'address line 2'] },
    { key: 'city', synonyms: ['city', 'town', 'locality'] },
    { key: 'postcode', synonyms: ['postcode', 'post code', 'zip'] },
    { key: 'type', synonyms: ['type', 'property type', 'category'] },
    { key: 'units', synonyms: ['units', 'unit count', 'flats'] },
    { key: 'floors', synonyms: ['floors', 'floor count', 'storeys'] },
  ],
  certificates: [
    { key: 'propertyReference', synonyms: ['property reference', 'property ref', 'reference', 'ref', 'property'] },
    { key: 'complianceCode', synonyms: ['compliance code', 'compliance type', 'code', 'type', 'certificate type'] },
    { key: 'issueDate', synonyms: ['issue date', 'issued', 'date issued'] },
    { key: 'expiryDate', synonyms: ['expiry date', 'expires', 'due date', 'next due'] },
    { key: 'reviewDate', synonyms: ['review date'] },
    { key: 'notes', synonyms: ['notes', 'note', 'comments', 'remarks'] },
  ],
};

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export function suggestMapping(columns: string[], kind: ImportKind): Record<string, string> {
  const used = new Set<string>();
  const mapping: Record<string, string> = {};
  for (const field of FIELDS[kind]) {
    const wanted = [field.key, ...field.synonyms].map(plain);
    const match = columns.find((c) => !used.has(c) && wanted.includes(plain(c)));
    if (match) {
      mapping[field.key] = match;
      used.add(match);
    }
  }
  return mapping;
}
