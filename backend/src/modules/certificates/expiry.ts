/** Calendar-date arithmetic for certificate expiry. All values are `YYYY-MM-DD`. */

/** Adds whole months; a day that does not exist in the target month becomes its last day. */
export function addMonths(day: string, months: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(wanted, last));
  return date.toISOString().slice(0, 10);
}

export interface ExpiryInput {
  issueDate: string;
  /** Entered by the user; always wins over a calculation. */
  expiryDate?: string;
  storeOnly: boolean;
  defaultRenewalMonths: number | null;
  renewalMonthsOverride: number | null;
}

/** `required` means the document type has no cycle, so the user must enter the date. */
export type ExpiryResult = { required: true } | { required: false; expiryDate: string | null; calculated: boolean };

export function resolveExpiry(input: ExpiryInput): ExpiryResult {
  if (input.expiryDate) return { required: false, expiryDate: input.expiryDate, calculated: false };
  if (input.storeOnly) return { required: false, expiryDate: null, calculated: false };
  const months = input.renewalMonthsOverride ?? input.defaultRenewalMonths;
  if (!months) return { required: true };
  return { required: false, expiryDate: addMonths(input.issueDate, months), calculated: true };
}
