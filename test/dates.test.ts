import { describe, expect, it } from 'vitest';
import { dateText, dateTimeText, isoTurkey, timeText } from '../src/dates';
import { withLocale } from '../src/i18n';

// 2026-11-29 11:05 UTC is 14:05 in Turkey.
const AT = Date.UTC(2026, 10, 29, 11, 5) / 1000;
const url = new URL('https://emanet.test/');

describe('dates', () => {
  it('writes one date format per language, in Turkey’s time', async () => {
    await withLocale({ locale: 'tr', url }, () => {
      expect(dateText(AT)).toBe('29.11.2026');
      expect(dateTimeText(AT)).toBe('29.11.2026 14:05');
      expect(dateTimeText(AT, false)).toBe('29.11 14:05');
      return Promise.resolve();
    });
    await withLocale({ locale: 'en', url }, () => {
      expect(dateText(AT)).toBe('29 Nov 2026');
      expect(dateTimeText(AT, false)).toBe('29 Nov 14:05');
      return Promise.resolve();
    });
    expect(timeText(AT)).toBe('14:05');
    expect(isoTurkey(AT)).toBe('2026-11-29T14:05+03:00');
    // Turkey's evening is already the next day for the date.
    expect(dateText(Date.UTC(2026, 11, 31, 22, 0) / 1000)).toBe('1 Jan 2027');
  });
});
