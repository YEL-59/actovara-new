import {
  calendarDay,
  computeGauges,
  daysUntil,
  evaluateProperty,
  evaluateRequirement,
  isActionOverdue,
  requirementStatus,
  StatusActionInput,
  StatusRequirementInput,
  StatusTypeInput,
} from './status.engine';

const PROP_ID = 'prop-1';
const NOW = new Date('2026-12-05T12:00:00.000Z');

const TYPE_STANDARD: StatusTypeInput = { id: 't-gas', name: 'Gas Safety', storeOnly: false, affectsRag: true };
const TYPE_STORE: StatusTypeInput = { id: 't-epc', name: 'Store Doc', storeOnly: true, affectsRag: true };
const TYPE_NON_RAG_EXPIRY: StatusTypeInput = { id: 't-ins', name: 'Insurance', storeOnly: false, affectsRag: false };
const TYPE_NON_RAG_STORE: StatusTypeInput = { id: 't-tdp', name: 'Tenancy Pack', storeOnly: true, affectsRag: false };

const typesById = new Map<string, StatusTypeInput>([
  [TYPE_STANDARD.id, TYPE_STANDARD],
  [TYPE_STORE.id, TYPE_STORE],
  [TYPE_NON_RAG_EXPIRY.id, TYPE_NON_RAG_EXPIRY],
  [TYPE_NON_RAG_STORE.id, TYPE_NON_RAG_STORE],
]);

function makeReq(
  id: string,
  complianceTypeId: string,
  expiryDate: string | Date | null | undefined,
  applicability: 'applicable' | 'not_applicable' = 'applicable',
) {
  const input: StatusRequirementInput = {
    id,
    propertyId: PROP_ID,
    complianceTypeId,
    applicability,
    currentCertificate: expiryDate === undefined ? null : { id: `cert-${id}`, expiryDate },
  };
  return { ...input, ...evaluateRequirement(input, typesById.get(complianceTypeId), 60, 'Europe/London', NOW) };
}

describe('requirementStatus and evaluateRequirement', () => {
  it('returns not_applicable regardless of certificate presence and clears nextDueDate', () => {
    const req = makeReq('r1', TYPE_STANDARD.id, '2020-01-01', 'not_applicable');
    expect(req.status).toBe('not_applicable');
    expect(req.nextDueDate).toBeUndefined();
  });

  it('returns missing when no current certificate exists', () => {
    const req = makeReq('r1', TYPE_STANDARD.id, undefined);
    expect(req.status).toBe('missing');
    expect(req.nextDueDate).toBeUndefined();
  });

  it('returns store_only for storeOnly types even when an expiryDate is present, and clears nextDueDate', () => {
    const req = makeReq('r1', TYPE_STORE.id, '2026-12-01');
    expect(req.status).toBe('store_only');
    expect(req.nextDueDate).toBeUndefined();
  });

  it('returns valid when a tracked certificate has no expiryDate', () => {
    const req = makeReq('r1', TYPE_STANDARD.id, null);
    expect(req.status).toBe('valid');
    expect(req.nextDueDate).toBeUndefined();
  });

  it.each([
    ['2026-12-04', 'overdue'], // -1 day
    ['2026-12-05', 'due_soon'], // 0 days (due today)
    ['2027-02-03', 'due_soon'], // +60 days (exact dueSoonDays boundary)
    ['2027-02-04', 'valid'], // +61 days (one day past dueSoonDays)
  ] as const)('evaluates expiry %s as %s with dueSoonDays=60', (expiry, expected) => {
    const evaluated = evaluateRequirement(
      {
        id: 'r1',
        propertyId: PROP_ID,
        complianceTypeId: TYPE_STANDARD.id,
        applicability: 'applicable',
        currentCertificate: { id: 'c1', expiryDate: expiry },
      },
      TYPE_STANDARD,
      60,
      'Europe/London',
      NOW,
    );
    expect(evaluated.status).toBe(expected);
    expect(evaluated.nextDueDate).toBe(expiry);
  });

  it('treats Prisma @db.Date UTC midnight values as calendar dates', () => {
    expect(requirementStatus({ applicability: 'applicable' }, { id: 'c1', expiryDate: new Date('2026-12-05T00:00:00.000Z') }, TYPE_STANDARD, 60, 'America/New_York', new Date('2026-12-05T23:00:00.000Z'))).toBe('due_soon');
  });
});

describe('date and timezone boundaries', () => {
  it('crosses midnight in UK BST (UTC+1) at 23:00Z, not 00:00Z', () => {
    const justBeforeLondonMidnight = new Date('2026-07-01T22:59:59.999Z'); // 23:59:59 BST on 1 Jul
    const atLondonMidnight = new Date('2026-07-01T23:00:00.000Z'); // 00:00:00 BST on 2 Jul

    expect(daysUntil('2026-07-01', 'Europe/London', justBeforeLondonMidnight)).toBe(0);
    expect(requirementStatus({ applicability: 'applicable' }, { id: 'c', expiryDate: '2026-07-01' }, TYPE_STANDARD, 30, 'Europe/London', justBeforeLondonMidnight)).toBe('due_soon');

    expect(daysUntil('2026-07-01', 'Europe/London', atLondonMidnight)).toBe(-1);
    expect(requirementStatus({ applicability: 'applicable' }, { id: 'c', expiryDate: '2026-07-01' }, TYPE_STANDARD, 30, 'Europe/London', atLondonMidnight)).toBe('overdue');

    // In UTC at 23:00Z it is still 1 Jul, so not overdue in UTC yet.
    expect(daysUntil('2026-07-01', 'UTC', atLondonMidnight)).toBe(0);
  });

  it('respects negative UTC offset timezones for today', () => {
    // 2026-01-16 03:00 UTC is 2026-01-15 22:00 EST (America/New_York).
    const nyEvening = new Date('2026-01-16T03:00:00.000Z');
    expect(daysUntil('2026-01-15', 'America/New_York', nyEvening)).toBe(0);
    expect(daysUntil('2026-01-15', 'Europe/London', nyEvening)).toBe(-1);
  });

  it('keeps exact calendar day counts across UK spring and autumn DST transitions', () => {
    // Clocks go forward 2026-03-29 (23h day) and back 2026-10-25 (25h day).
    expect(daysUntil('2026-04-27', 'Europe/London', new Date('2026-03-28T12:00:00.000Z'))).toBe(30);
    expect(daysUntil('2026-11-23', 'Europe/London', new Date('2026-10-24T12:00:00.000Z'))).toBe(30);
    expect(calendarDay('2026-07-01T23:30:00.000Z', 'Europe/London')).toBe('2026-07-02');
  });

  it('evaluates action overdue boundaries accurately', () => {
    expect(isActionOverdue({ status: 'open', dueDate: new Date('2026-12-05T00:00:00.000Z') }, 'Europe/London', NOW)).toBe(false);
    expect(isActionOverdue({ status: 'open', dueDate: new Date('2026-12-04T00:00:00.000Z') }, 'Europe/London', NOW)).toBe(true);
    expect(isActionOverdue({ status: 'awaiting_verification', dueDate: '2026-12-04' }, 'Europe/London', NOW)).toBe(true);
    expect(isActionOverdue({ status: 'closed', dueDate: '2026-12-01' }, 'Europe/London', NOW)).toBe(false);
  });
});

describe('evaluateProperty RAG, counts, nextDue and affectsRag=false', () => {
  const validReq = makeReq('r-valid', TYPE_STANDARD.id, '2027-06-01');
  const dueSoonReq = makeReq('r-soon', TYPE_STANDARD.id, '2027-01-10');
  const overdueReq = makeReq('r-over', TYPE_STANDARD.id, '2026-11-01');
  const missingReq = makeReq('r-miss', TYPE_STANDARD.id, undefined);
  const storeReq = makeReq('r-store', TYPE_STORE.id, '2026-10-01');
  const naReq = makeReq('r-na', TYPE_STANDARD.id, undefined, 'not_applicable');

  const act = (status: StatusActionInput['status'], priority: StatusActionInput['priority'], dueDate: string): StatusActionInput => ({
    propertyId: PROP_ID,
    status,
    priority,
    dueDate,
  });

  it('is green when all RAG requirements are valid/store_only/not_applicable and all actions are closed', () => {
    const res = evaluateProperty({
      requirements: [validReq, storeReq, naReq],
      typesById,
      actions: [act('closed', 'urgent', '2026-11-01')],
      currentCertificateCount: 2,
      now: NOW,
    });
    expect(res.ragStatus).toBe('green');
    expect(res.counts).toEqual({
      certificates: 2,
      overdue: 0,
      dueSoon: 0,
      missing: 0,
      openActions: 0,
      overdueActions: 0,
      urgentActions: 0,
    });
    expect(res.nextDue).toEqual({ date: '2027-06-01', complianceTypeName: 'Gas Safety' });
  });

  it('is amber for dueSoon requirements or non-urgent non-overdue open actions', () => {
    expect(
      evaluateProperty({ requirements: [validReq, dueSoonReq], typesById, actions: [], currentCertificateCount: 2, now: NOW }).ragStatus,
    ).toBe('amber');

    expect(
      evaluateProperty({
        requirements: [validReq],
        typesById,
        actions: [act('open', 'high', '2026-12-05')],
        currentCertificateCount: 1,
        now: NOW,
      }).ragStatus,
    ).toBe('amber');
  });

  it.each([
    ['overdue requirement', [validReq, overdueReq], []],
    ['missing requirement', [validReq, missingReq], []],
    ['overdue open action', [validReq], [act('in_progress', 'low', '2026-12-04')]],
    ['urgent open action (not overdue)', [validReq], [act('open', 'urgent', '2027-01-01')]],
  ] as const)('is red on %s', (_label, requirements, actions) => {
    expect(evaluateProperty({ requirements: [...requirements], typesById, actions: [...actions], currentCertificateCount: 1, now: NOW }).ragStatus).toBe(
      'red',
    );
  });

  it('excludes affectsRag=false requirements from RAG, counts and nextDue while preserving their own status', () => {
    const nonRagOverdue = makeReq('r-ins', TYPE_NON_RAG_EXPIRY.id, '2025-01-01');
    const nonRagMissing = makeReq('r-tdp', TYPE_NON_RAG_STORE.id, undefined);
    expect(nonRagOverdue.status).toBe('overdue');
    expect(nonRagMissing.status).toBe('missing');

    const res = evaluateProperty({
      requirements: [validReq, nonRagOverdue, nonRagMissing],
      typesById,
      actions: [],
      currentCertificateCount: 2,
      now: NOW,
    });
    expect(res.ragStatus).toBe('green');
    expect(res.counts).toEqual({
      certificates: 2,
      overdue: 0,
      dueSoon: 0,
      missing: 0,
      openActions: 0,
      overdueActions: 0,
      urgentActions: 0,
    });
    expect(res.nextDue).toEqual({ date: '2027-06-01', complianceTypeName: 'Gas Safety' });
  });

  it('picks the earliest valid/due_soon/overdue RAG requirement as nextDue', () => {
    const res = evaluateProperty({
      requirements: [validReq, dueSoonReq, overdueReq],
      typesById,
      actions: [],
      currentCertificateCount: 3,
      now: NOW,
    });
    expect(res.nextDue).toEqual({ date: '2026-11-01', complianceTypeName: 'Gas Safety' });
  });
});

describe('computeGauges', () => {
  it('computes rounded percentages excluding not_applicable and affectsRag=false', () => {
    const reqs = [
      makeReq('1', TYPE_STANDARD.id, '2027-06-01'), // valid -> inDate
      makeReq('2', TYPE_STANDARD.id, '2027-01-10'), // due_soon -> inDate
      makeReq('3', TYPE_STORE.id, null), // store_only (affectsRag: true) -> inDate
      makeReq('4', TYPE_STANDARD.id, '2026-10-01'), // overdue -> not inDate
      makeReq('5', TYPE_STANDARD.id, undefined, 'not_applicable'), // excluded
      makeReq('6', TYPE_NON_RAG_EXPIRY.id, '2025-01-01'), // affectsRag: false -> excluded
    ];
    const actions: Array<Pick<StatusActionInput, 'status'>> = [
      { status: 'closed' },
      { status: 'open' },
      { status: 'awaiting_verification' },
    ];
    // 3 of 4 in date = 75%; 1 of 3 actions closed = 33%; overall = round((75 + 33)/2) = 54%.
    expect(computeGauges({ requirements: reqs, typesById, actions })).toEqual({
      certificatesInDate: 75,
      actionsClosed: 33,
      overall: 54,
      inDateCount: 3,
    });
  });

  it('returns zeroes for an empty portfolio', () => {
    expect(computeGauges({ requirements: [], typesById, actions: [] })).toEqual({
      certificatesInDate: 0,
      actionsClosed: 0,
      overall: 0,
      inDateCount: 0,
    });
  });
});
