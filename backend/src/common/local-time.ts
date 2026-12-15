/** How far `timezone` is ahead of UTC at `at`, in milliseconds. */
function offsetMs(timezone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wall - Math.floor(at.getTime() / 1000) * 1000;
}

/** The last millisecond of the calendar day `YYYY-MM-DD` in `timezone`, as an instant. */
export function endOfDay(day: string, timezone: string): Date {
  const wall = Date.parse(`${day}T23:59:59.999Z`);
  const guess = new Date(wall - offsetMs(timezone, new Date(wall)));
  return new Date(wall - offsetMs(timezone, guess));
}
