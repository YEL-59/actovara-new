import { endOfDay } from './local-time';

describe('end of day in a timezone', () => {
  it('follows British summer and winter time', () => {
    expect(endOfDay('2026-01-15', 'Europe/London').toISOString()).toBe('2026-01-15T23:59:59.999Z');
    expect(endOfDay('2026-07-15', 'Europe/London').toISOString()).toBe('2026-07-15T22:59:59.999Z');
  });

  it('is right on the days the clocks change and away from London', () => {
    expect(endOfDay('2026-03-29', 'Europe/London').toISOString()).toBe('2026-03-29T22:59:59.999Z');
    expect(endOfDay('2026-10-25', 'Europe/London').toISOString()).toBe('2026-10-25T23:59:59.999Z');
    expect(endOfDay('2026-07-15', 'Asia/Dhaka').toISOString()).toBe('2026-07-15T17:59:59.999Z');
    expect(endOfDay('2026-01-15', 'America/New_York').toISOString()).toBe('2026-01-16T04:59:59.999Z');
  });
});
