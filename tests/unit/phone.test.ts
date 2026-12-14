import { describe, expect, it } from 'vitest';
import { normalizePhone } from '@/lib/phone';

describe('normalizePhone', () => {
  it('prefixes the shop country code for national numbers', () => {
    expect(normalizePhone('12 345 678', '+216')).toBe('+21612345678');
    expect(normalizePhone('012345678', '+216')).toBe('+21612345678');
  });

  it('keeps international numbers and converts 00 prefixes', () => {
    expect(normalizePhone('+33 6 12 34 56 78', '+216')).toBe('+33612345678');
    expect(normalizePhone('0033612345678', '+216')).toBe('+33612345678');
  });

  it('does not double-prefix a number that already starts with the country code', () => {
    expect(normalizePhone('21612345678', '+216')).toBe('+21612345678');
  });

  it('rejects empty or implausible numbers', () => {
    expect(normalizePhone('', '+216')).toBeNull();
    expect(normalizePhone('123', '+216')).toBeNull();
    expect(normalizePhone('+0123456789', '+216')).toBeNull();
  });
});
