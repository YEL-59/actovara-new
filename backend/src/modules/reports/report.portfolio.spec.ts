import { renderPortfolioPdf } from './report.portfolio';

describe('portfolio summary PDF', () => {
  const base = { reference: 'ACT-PORTFOLIO-20261229-ABC123', generatedAt: new Date('2026-12-29T10:00:00Z'), generatedByName: 'Hannah Clarke', organisationName: 'Demo Lettings Ltd' };

  it('renders a PDF with one row per property, including when there are no properties', async () => {
    const pdf = await renderPortfolioPdf({
      ...base,
      rows: [{ name: 'Brookfield House', reference: 'REF-001', type: 'residential', rag: 'red', overdue: 2, dueSoon: 1, missing: 0, openActions: 3 }],
    });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const empty = await renderPortfolioPdf({ ...base, rows: [] });
    expect(empty.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('spreads many rows over more than one page', async () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({ name: `Property ${i}`, reference: `REF-${i}`, type: 'hmo', rag: 'green' as const, overdue: 0, dueSoon: 0, missing: 0, openActions: 0 }));
    const pdf = await renderPortfolioPdf({ ...base, rows });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.toString('latin1')).toMatch(/\/Count 2/);
  });
});
