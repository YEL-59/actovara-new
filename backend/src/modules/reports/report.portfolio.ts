import PDFDocument from 'pdfkit';

const MARGIN = 48;
const INK = '#0f223d';
const MUTED = '#5b6b82';
const RULE = '#d9dee7';
const RAG_LABEL = { red: 'RED', amber: 'AMBER', green: 'GREEN' } as const;

export interface PortfolioRow {
  name: string;
  reference: string;
  type: string;
  rag: keyof typeof RAG_LABEL;
  overdue: number;
  dueSoon: number;
  missing: number;
  openActions: number;
}

export interface PortfolioPdfInput {
  reference: string;
  generatedAt: Date;
  generatedByName: string;
  organisationName: string;
  rows: PortfolioRow[];
}

interface Column {
  title: string;
  width: number;
  align?: 'left' | 'right' | 'center';
  value: (row: PortfolioRow) => string;
}

const COLUMNS: Column[] = [
  { title: 'Property', width: 170, value: (r) => r.name },
  { title: 'Reference', width: 95, value: (r) => r.reference },
  { title: 'Type', width: 70, value: (r) => r.type.replace(/_/g, ' ') },
  { title: 'RAG', width: 60, value: (r) => RAG_LABEL[r.rag] },
  { title: 'Overdue', width: 50, align: 'right', value: (r) => String(r.overdue) },
  { title: 'Due soon', width: 55, align: 'right', value: (r) => String(r.dueSoon) },
  { title: 'Missing', width: 50, align: 'right', value: (r) => String(r.missing) },
  { title: 'Open actions', width: 55, align: 'right', value: (r) => String(r.openActions) },
];

/** One page per portfolio: a summary line for each active property, with totals. */
export function renderPortfolioPdf({ reference, generatedAt, generatedByName, organisationName, rows }: PortfolioPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: `Portfolio summary ${reference}` } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - MARGIN;

  const drawHeader = () => {
    let x = MARGIN;
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
    for (const col of COLUMNS) {
      doc.text(col.title.toUpperCase(), x, y, { width: col.width - 6, align: col.align ?? 'left', lineBreak: false });
      x += col.width;
    }
    doc.moveTo(MARGIN, y + 14).lineTo(MARGIN + width, y + 14).strokeColor(RULE).stroke();
    doc.y = y + 20;
  };

  doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text('Portfolio compliance summary', MARGIN, MARGIN);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(MUTED)
    .text(`${organisationName}  |  ${reference}  |  Generated ${generatedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC by ${generatedByName}`);
  doc.moveDown(1.2);
  drawHeader();

  const totals = { overdue: 0, dueSoon: 0, missing: 0, openActions: 0 };
  doc.font('Helvetica').fontSize(9).fillColor(INK);
  for (const row of rows) {
    if (doc.y + 18 > bottom()) {
      doc.addPage();
      drawHeader();
      doc.font('Helvetica').fontSize(9).fillColor(INK);
    }
    totals.overdue += row.overdue;
    totals.dueSoon += row.dueSoon;
    totals.missing += row.missing;
    totals.openActions += row.openActions;
    const y = doc.y;
    let x = MARGIN;
    for (const col of COLUMNS) {
      doc.text(col.value(row), x, y, { width: col.width - 6, align: col.align ?? 'left', lineBreak: false, ellipsis: true });
      x += col.width;
    }
    doc.y = y + 16;
  }

  if (rows.length === 0) {
    doc.moveDown().fillColor(MUTED).text('There are no active properties in this organisation.', MARGIN);
  } else {
    doc.moveDown(0.5);
    doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).strokeColor(RULE).stroke();
    doc.moveDown(0.5);
    const y = doc.y;
    let x = MARGIN;
    doc.font('Helvetica-Bold').fillColor(INK);
    COLUMNS.forEach((col, i) => {
      const text = i === 0 ? `Total: ${rows.length} properties` : i === 4 ? String(totals.overdue) : i === 5 ? String(totals.dueSoon) : i === 6 ? String(totals.missing) : i === 7 ? String(totals.openActions) : '';
      doc.text(text, x, y, { width: col.width - 6, align: col.align ?? 'left', lineBreak: false });
      x += col.width;
    });
  }

  doc.moveDown(2);
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(MUTED)
    .text('This summary shows the state of each active property when it was generated. Check the individual property reports for the full evidence.', MARGIN, undefined, { width });

  doc.end();
  return finished;
}
