import type { ActionStatus, Applicability, Priority } from '../../generated/prisma/client';

export type Rag = 'green' | 'amber' | 'red';
export type RequirementStatus = 'valid' | 'due_soon' | 'overdue' | 'missing' | 'not_applicable' | 'store_only';

export interface StatusTypeInput {
  id: string;
  name: string;
  storeOnly: boolean;
  affectsRag: boolean;
}

export interface StatusCertificateInput {
  id: string;
  expiryDate: Date | string | null;
}

export interface StatusRequirementInput {
  id: string;
  propertyId: string;
  complianceTypeId: string;
  applicability: Applicability;
  currentCertificate?: StatusCertificateInput | null;
}

export interface StatusActionInput {
  propertyId: string;
  status: ActionStatus;
  priority: Priority;
  dueDate: Date | string;
}

export interface EvaluatedRequirement {
  status: RequirementStatus;
  nextDueDate?: string;
}

export interface PropertyCounts {
  certificates: number;
  overdue: number;
  dueSoon: number;
  missing: number;
  openActions: number;
  overdueActions: number;
  urgentActions: number;
}

export interface EvaluatedProperty {
  ragStatus: Rag;
  counts: PropertyCounts;
  nextDue?: { date: string; complianceTypeName: string };
}

export interface PortfolioGauges {
  overall: number;
  certificatesInDate: number;
  actionsClosed: number;
  inDateCount: number;
}

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const formatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = formatters.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone });
    formatters.set(timezone, fmt);
  }
  return fmt;
}

/** Formats `now` as `YYYY-MM-DD` in the organisation's timezone. */
export function todayInTimezone(timezone = 'Europe/London', now: Date = new Date()): string {
  return dayFormatter(timezone).format(now);
}

/**
 * Normalises a calendar date (`YYYY-MM-DD` or Prisma `@db.Date` UTC midnight) or an instant to `YYYY-MM-DD`.
 * Prisma `@db.Date` columns arrive as UTC midnight and represent a wall-clock calendar date, not an instant.
 */
export function calendarDay(value: Date | string, timezone = 'Europe/London'): string {
  if (typeof value === 'string') {
    if (ISO_DAY.test(value)) return value;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid date value: ${value}`);
    return dayFormatter(timezone).format(parsed);
  }
  if (Number.isNaN(value.getTime())) throw new Error('Invalid Date instance');
  if (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    return value.toISOString().slice(0, 10);
  }
  return dayFormatter(timezone).format(value);
}

/** Whole calendar days from today (in `timezone`) to `target`; negative means in the past. */
export function daysUntil(target: Date | string, timezone = 'Europe/London', now: Date = new Date()): number {
  const todayMs = Date.parse(todayInTimezone(timezone, now));
  const targetMs = Date.parse(calendarDay(target, timezone));
  return Math.round((targetMs - todayMs) / DAY_MS);
}

/** Documents count towards RAG unless the type explicitly sets `affectsRag: false`. */
export const affectsRag = (type: Pick<StatusTypeInput, 'affectsRag'> | undefined): boolean => type?.affectsRag !== false;

/** Requirement status rules matching `frontend/src/mocks/engine.ts`. */
export function requirementStatus(
  req: Pick<StatusRequirementInput, 'applicability'>,
  cert: StatusCertificateInput | null | undefined,
  type: Pick<StatusTypeInput, 'storeOnly'> | undefined,
  dueSoonDays: number,
  timezone = 'Europe/London',
  now: Date = new Date(),
): RequirementStatus {
  if (req.applicability === 'not_applicable') return 'not_applicable';
  if (!cert) return 'missing';
  if (type?.storeOnly) return 'store_only';
  if (!cert.expiryDate) return 'valid';
  const remaining = daysUntil(cert.expiryDate, timezone, now);
  if (remaining < 0) return 'overdue';
  if (remaining <= dueSoonDays) return 'due_soon';
  return 'valid';
}

export function evaluateRequirement(
  req: StatusRequirementInput,
  type: StatusTypeInput | undefined,
  dueSoonDays: number,
  timezone = 'Europe/London',
  now: Date = new Date(),
): EvaluatedRequirement {
  const cert = req.currentCertificate ?? undefined;
  const status = requirementStatus(req, cert, type, dueSoonDays, timezone, now);
  const nextDueDate =
    status === 'not_applicable' || status === 'store_only' || !cert?.expiryDate
      ? undefined
      : calendarDay(cert.expiryDate, timezone);
  return { status, nextDueDate };
}

export function isActionOverdue(
  action: Pick<StatusActionInput, 'status' | 'dueDate'>,
  timezone = 'Europe/London',
  now: Date = new Date(),
): boolean {
  return action.status !== 'closed' && daysUntil(action.dueDate, timezone, now) < 0;
}

/**
 * Computes property RAG, counts, and next due date.
 * Requirements whose type has `affectsRag: false` are excluded from RAG, counts, and `nextDue`.
 */
export function evaluateProperty(input: {
  requirements: ReadonlyArray<StatusRequirementInput & EvaluatedRequirement>;
  typesById: ReadonlyMap<string, StatusTypeInput>;
  actions: ReadonlyArray<StatusActionInput>;
  currentCertificateCount: number;
  timezone?: string;
  now?: Date;
}): EvaluatedProperty {
  const timezone = input.timezone ?? 'Europe/London';
  const now = input.now ?? new Date();

  const ragReqs = input.requirements.filter((r) => affectsRag(input.typesById.get(r.complianceTypeId)));
  const overdue = ragReqs.filter((r) => r.status === 'overdue').length;
  const missing = ragReqs.filter((r) => r.status === 'missing').length;
  const dueSoon = ragReqs.filter((r) => r.status === 'due_soon').length;

  const openActions = input.actions.filter((a) => a.status !== 'closed').length;
  const overdueActions = input.actions.filter((a) => isActionOverdue(a, timezone, now)).length;
  const urgentActions = input.actions.filter((a) => a.status !== 'closed' && a.priority === 'urgent').length;

  let ragStatus: Rag = 'green';
  if (overdue + missing > 0 || overdueActions > 0 || urgentActions > 0) ragStatus = 'red';
  else if (dueSoon > 0 || openActions > 0) ragStatus = 'amber';

  const next = ragReqs
    .filter((r) => r.nextDueDate && (r.status === 'valid' || r.status === 'due_soon' || r.status === 'overdue'))
    .sort((a, b) => a.nextDueDate!.localeCompare(b.nextDueDate!))[0];

  return {
    ragStatus,
    counts: {
      certificates: input.currentCertificateCount,
      overdue,
      dueSoon,
      missing,
      openActions,
      overdueActions,
      urgentActions,
    },
    nextDue: next
      ? { date: next.nextDueDate!, complianceTypeName: input.typesById.get(next.complianceTypeId)?.name ?? '' }
      : undefined,
  };
}

/** Gauge percentages matching `frontend/src/mocks/engine.ts`. Only `affectsRag` requirements are included. */
export function computeGauges(input: {
  requirements: ReadonlyArray<Pick<StatusRequirementInput, 'applicability' | 'complianceTypeId'> & EvaluatedRequirement>;
  typesById: ReadonlyMap<string, StatusTypeInput>;
  actions: ReadonlyArray<Pick<StatusActionInput, 'status'>>;
}): PortfolioGauges {
  const tracked = input.requirements.filter(
    (r) => r.applicability === 'applicable' && affectsRag(input.typesById.get(r.complianceTypeId)),
  );
  const inDateCount = tracked.filter((r) => r.status === 'valid' || r.status === 'due_soon' || r.status === 'store_only').length;
  const certificatesInDate = tracked.length ? Math.round((inDateCount / tracked.length) * 100) : 0;
  const closedActions = input.actions.filter((a) => a.status === 'closed').length;
  const actionsClosed = input.actions.length ? Math.round((closedActions / input.actions.length) * 100) : 0;
  return {
    certificatesInDate,
    actionsClosed,
    overall: Math.round((certificatesInDate + actionsClosed) / 2),
    inDateCount,
  };
}
