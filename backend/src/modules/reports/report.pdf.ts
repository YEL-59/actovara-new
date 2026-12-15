import PDFDocument from 'pdfkit';
import type { Snapshot } from './report.snapshot';

const MARGIN = 48;
const INK = '#0f223d';
const MUTED = '#5b6b82';
const RULE = '#d9dee7';

const STATUS_LABEL: Record<string, string> = {
  valid: 'Valid',
  due_soon: 'Due soon',
  overdue: 'Overdue',
  missing: 'Missing',
  not_applicable: 'Not applicable',
  store_only: 'Stored',
  open: 'Open',
  in_progress: 'In progress',
  awaiting_verification: 'Awaiting verification',
  closed: 'Closed',
};
const RAG_LABEL = { red: 'RED', amber: 'AMBER', green: 'GREEN' } as const;

const date = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`));

const instant = (value: Date | string, timezone: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: timezone, timeZoneName: 'short' }).format(
    new Date(value),
  );

export interface ReportPdfInput {
  reference: string;
  generatedAt: Date;
  generatedByName: string;
  snapshot: Snapshot;
}

interface Column {
  title: string;
  width: number;
}

/** The report as an A4 document. Uses the built-in PDF fonts, which cover Western European characters only. */
export function renderReportPdf({ reference, generatedAt, generatedByName, snapshot }: ReportPdfInput): Promise<Buffer> {
  const { data, summary, timezone } = snapshot;
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Compliance report ${reference}`, Author: data.organisation.name, CreationDate: generatedAt },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - MARGIN - 24;
  const room = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const heading = (title: string) => {
    room(60);
    doc.moveDown(0.9).font('Helvetica-Bold').fontSize(12.5).fillColor(INK).text(title, MARGIN, doc.y, { width });
    doc.moveDown(0.35);
  };
  const line = (text: string, options: { bold?: boolean; muted?: boolean; size?: number } = {}) => {
    doc
      .font(options.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(options.size ?? 9.5)
      .fillColor(options.muted ? MUTED : INK);
    room(doc.heightOfString(text, { width }) + 2);
    doc.text(text, MARGIN, doc.y, { width });
  };

  const table = (columns: Column[], rows: string[][], empty: string) => {
    if (!rows.length) return line(empty, { muted: true });
    const draw = (cells: string[], header: boolean) => {
      doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
      const height = Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: columns[i].width - 8 }))) + 8;
      if (doc.y + height > bottom()) {
        doc.addPage();
        if (!header) draw(columns.map((c) => c.title), true);
        doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
      }
      const top = doc.y;
      let x = MARGIN;
      cells.forEach((cell, i) => {
        doc.fillColor(header ? MUTED : INK).text(cell, x + 4, top + 4, { width: columns[i].width - 8 });
        x += columns[i].width;
      });
      doc.moveTo(MARGIN, top + height).lineTo(MARGIN + width, top + height).lineWidth(0.5).strokeColor(RULE).stroke();
      doc.x = MARGIN;
      doc.y = top + height;
    };
    room(48);
    draw(columns.map((c) => c.title), true);
    for (const row of rows) draw(row, false);
  };

  line('COMPLIANCE REPORT', { muted: true, bold: true, size: 9 });
  line(data.property.name, { bold: true, size: 20 });
  line(data.property.address, { muted: true, size: 10.5 });
  doc.moveDown(0.6);
  line(`Report reference: ${reference}`, { bold: true });
  line(`Generated: ${instant(generatedAt, timezone)} by ${generatedByName}`);
  line(`Organisation: ${data.organisation.name}`);
  line(`Property reference: ${data.property.reference}  |  Type: ${data.property.propertyType}  |  Manager: ${data.property.managerName}`);

  heading('Summary');
  line(`Status at generation: ${RAG_LABEL[summary.rag]}`, { bold: true });
  const c = data.counts;
  line(`Valid ${c.valid}  |  Due soon ${c.dueSoon}  |  Overdue ${c.overdue}  |  Missing ${c.missing}  |  Stored ${c.storeOnly}  |  Not applicable ${c.notApplicable}`);
  line(`Open actions ${c.openActions}  |  Closed actions ${c.closedActions}`);

  heading('Requirements');
  table(
    [
      { title: 'Document type', width: width * 0.34 },
      { title: 'Status', width: width * 0.16 },
      { title: 'Expiry', width: width * 0.15 },
      { title: 'Current certificate', width: width * 0.35 },
    ],
    data.requirements.map((r) => [
      r.complianceTypeName + (r.affectsRag ? '' : ' (not counted in status)'),
      STATUS_LABEL[r.status] + ('naReason' in r && r.naReason ? `: ${r.naReason}` : ''),
      r.expiryDate ? date(r.expiryDate) : '-',
      r.currentCertificateVersion ? `${r.currentCertificateName ?? 'No file'} (version ${r.currentCertificateVersion})` : '-',
    ]),
    'No requirements recorded.',
  );

  heading('Certificate references');
  table(
    [
      { title: 'Document type', width: width * 0.28 },
      { title: 'File and version', width: width * 0.32 },
      { title: 'Issued', width: width * 0.13 },
      { title: 'Expiry', width: width * 0.13 },
      { title: 'Uploaded by', width: width * 0.14 },
    ],
    data.certificates.map((x) => [x.complianceTypeName, `${x.fileName} (v${x.version})\nRef ${x._id}`, date(x.issueDate), x.expiryDate ? date(x.expiryDate) : '-', x.uploadedByName]),
    'No certificates recorded.',
  );

  const actions = (title: string, rows: Snapshot['data']['actions'], empty: string) => {
    heading(title);
    if (!rows.length) line(empty, { muted: true });
    for (const a of rows) {
      room(70);
      line(`${a.reference}  ${a.title}`, { bold: true });
      line(`${STATUS_LABEL[a.status]}  |  Priority ${a.priority}  |  Due ${date(a.dueDate)}  |  Owner ${a.ownerName}`, { muted: true, size: 8.5 });
      if (a.completionMethod) {
        const how = a.completionMethod === 'evidence' ? 'with evidence' : 'by written confirmation';
        const when = a.completedAt ? ` on ${instant(a.completedAt, timezone)}` : '';
        line(`Completed ${how}${a.completedByName ? ` by ${a.completedByName}` : ''}${when}: ${a.completionNote ?? ''}`, { size: 8.5 });
      }
      if (a.closedAt) line(`Verified by ${a.verifiedByName ?? 'Org Admin'} on ${instant(a.closedAt, timezone)}: ${a.closureSummary ?? ''}`, { size: 8.5 });
      line(`Evidence: ${a.evidenceRefs.length ? a.evidenceRefs.join('; ') : 'none'}`, { size: 8.5 });
      doc.moveDown(0.5);
    }
  };
  actions('Open actions', data.actions.filter((a) => a.status !== 'closed'), 'No open actions.');
  actions('Closed actions', data.actions.filter((a) => a.status === 'closed'), 'No closed actions.');

  heading('Disclaimer');
  line(data.disclaimerText, { muted: true, size: 8.5 });

  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i += 1) {
    doc.switchToPage(start + i);
    // Writing inside the bottom margin would otherwise start a new page.
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(MUTED)
      .text(`${reference}  |  Page ${i + 1} of ${count}`, MARGIN, doc.page.height - MARGIN + 8, { width, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margin;
  }
  doc.end();
  return done;
}
