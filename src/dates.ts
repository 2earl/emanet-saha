import { currentLocale } from './i18n';

/**
 * One way to write a date in each language, the same in every Emanet app, always in Turkey's time
 * (UTC+3 all year): Turkish 29.11.2026 14:05, English 29 Nov 2026 14:05. Written out by hand, not
 * with Intl, so it doesn't change with the runtime's locale data. Files for machines (CSV, the
 * accountant's month, a sealed record) keep ISO dates.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const inTurkey = (unix: number) => new Date((unix + 3 * 3600) * 1000);
const two = (n: number) => String(n).padStart(2, '0');

/** 29.11.2026 / 29 Nov 2026; without the year, 29.11 / 29 Nov. */
export function dateText(unix: number, withYear = true): string {
  const d = inTurkey(unix);
  const [day, month, year] = [d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear()];
  return currentLocale() === 'tr'
    ? `${two(day)}.${two(month + 1)}${withYear ? `.${String(year)}` : ''}`
    : `${String(day)} ${MONTHS[month] ?? ''}${withYear ? ` ${String(year)}` : ''}`;
}

/** 14:05, on the 24-hour clock in both languages. */
export function timeText(unix: number): string {
  const d = inTurkey(unix);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

export const dateTimeText = (unix: number, withYear = true): string =>
  `${dateText(unix, withYear)} ${timeText(unix)}`;

/** For `<time datetime>`: Turkey's local time with its offset. */
export const isoTurkey = (unix: number): string =>
  `${inTurkey(unix).toISOString().slice(0, 16)}+03:00`;
