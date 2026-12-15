import { BadRequestException } from '@nestjs/common';
import { calendarDay } from '../status/status.engine';

/** Accepts `YYYY-MM-DD` or an ISO instant; returns the calendar day in the organisation's timezone. */
export function parseDay(path: string, value: string, timezone: string): string {
  const parsed = new Date(value);
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const valid =
    /^\d{4}-\d{2}-\d{2}($|T)/.test(value) && !Number.isNaN(parsed.getTime()) && (!dayOnly || parsed.toISOString().startsWith(value));
  if (!valid) {
    const message = 'Enter a real date.';
    throw new BadRequestException({ message, errorSources: [{ path, message }] });
  }
  return dayOnly ? value : calendarDay(parsed.toISOString(), timezone);
}
