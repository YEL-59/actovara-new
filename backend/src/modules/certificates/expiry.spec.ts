import { addMonths, resolveExpiry } from './expiry';

describe('certificate expiry', () => {
  it('adds months and clamps to the end of a shorter month', () => {
    expect(addMonths('2026-03-15', 12)).toBe('2027-03-15');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  const base = { issueDate: '2026-01-10', storeOnly: false, defaultRenewalMonths: 12, renewalMonthsOverride: null };

  it('uses the entered date first, then the override, then the default cycle', () => {
    expect(resolveExpiry({ ...base, expiryDate: '2026-06-01' })).toEqual({ required: false, expiryDate: '2026-06-01', calculated: false });
    expect(resolveExpiry(base)).toEqual({ required: false, expiryDate: '2027-01-10', calculated: true });
    expect(resolveExpiry({ ...base, renewalMonthsOverride: 6 })).toEqual({ required: false, expiryDate: '2026-07-10', calculated: true });
  });

  it('gives stored documents no expiry and asks for a date when there is no cycle', () => {
    expect(resolveExpiry({ ...base, storeOnly: true })).toEqual({ required: false, expiryDate: null, calculated: false });
    expect(resolveExpiry({ ...base, defaultRenewalMonths: null })).toEqual({ required: true });
    expect(resolveExpiry({ ...base, defaultRenewalMonths: null, renewalMonthsOverride: 24 })).toEqual({
      required: false,
      expiryDate: '2028-01-10',
      calculated: true,
    });
  });
});
