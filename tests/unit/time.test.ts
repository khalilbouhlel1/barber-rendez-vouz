import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDateInZone,
  formatTimeInZone,
  isValidDate,
  minutesToTime,
  startOfDateUtc,
  timeToMinutes,
  weekdayOfDate,
  zonedTimeToUtc,
} from '@/lib/time';

const PARIS = 'Europe/Paris';
const TUNIS = 'Africa/Tunis';

describe('time helpers', () => {
  it('converts shop-local wall time to UTC in a fixed-offset zone', () => {
    expect(zonedTimeToUtc('2026-06-16', '09:00', TUNIS).iso).toBe('2026-06-16T08:00:00.000Z');
    expect(zonedTimeToUtc('2026-12-16', '09:00', TUNIS).iso).toBe('2026-12-16T08:00:00.000Z');
  });

  it('rejects the spring-forward gap and accepts both sides of it', () => {
    expect(zonedTimeToUtc('2026-03-29', '02:30', PARIS).valid).toBe(false);
    expect(zonedTimeToUtc('2026-03-29', '01:30', PARIS).iso).toBe('2026-03-29T00:30:00.000Z');
    expect(zonedTimeToUtc('2026-03-29', '03:30', PARIS).iso).toBe('2026-03-29T01:30:00.000Z');
  });

  it('resolves ambiguous fall-back times deterministically', () => {
    const first = zonedTimeToUtc('2026-10-25', '02:30', PARIS);
    const second = zonedTimeToUtc('2026-10-25', '02:30', PARIS);
    expect(first.valid).toBe(true);
    expect(first.iso).toBe(second.iso);
    expect(formatTimeInZone(first.iso, PARIS)).toBe('02:30');
  });

  it('measures 23h and 25h DST days and 24h days elsewhere', () => {
    const dayLength = (date: string, zone: string) =>
      (startOfDateUtc(addDays(date, 1), zone) - startOfDateUtc(date, zone)) / 3_600_000;
    expect(dayLength('2026-03-29', PARIS)).toBe(23);
    expect(dayLength('2026-10-25', PARIS)).toBe(25);
    expect(dayLength('2026-06-16', TUNIS)).toBe(24);
    expect(dayLength('2026-12-16', TUNIS)).toBe(24);
  });

  it('formats dates and times in the shop zone, not the process zone', () => {
    expect(formatDateInZone('2026-06-15T23:30:00.000Z', TUNIS)).toBe('2026-06-16');
    expect(formatTimeInZone('2026-06-15T23:30:00.000Z', TUNIS)).toBe('00:30');
    expect(formatDateInZone('2026-03-29T00:30:00.000Z', PARIS)).toBe('2026-03-29');
    expect(formatTimeInZone('2026-03-29T00:30:00.000Z', PARIS)).toBe('01:30');
  });

  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('maps calendar dates to JS weekdays (0 = Sunday)', () => {
    expect(weekdayOfDate('2026-06-15')).toBe(1);
    expect(weekdayOfDate('2026-06-21')).toBe(0);
  });

  it('validates dates and times strictly', () => {
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-1-1')).toBe(false);
    expect(timeToMinutes('09:45')).toBe(585);
    expect(minutesToTime(585)).toBe('09:45');
    expect(minutesToTime(1440 + 5)).toBe('00:05');
  });
});
