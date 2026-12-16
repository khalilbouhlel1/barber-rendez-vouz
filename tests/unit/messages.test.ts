import { describe, expect, it } from 'vitest';
import ar from '@/messages/ar-TN.json';
import fr from '@/messages/fr.json';

function flattenKeys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return child !== null && typeof child === 'object' && !Array.isArray(child)
      ? flattenKeys(child as Record<string, unknown>, path)
      : [path];
  });
}

describe('translations', () => {
  it('fr and ar expose exactly the same message keys', () => {
    expect(flattenKeys(ar).sort()).toEqual(flattenKeys(fr).sort());
  });

  it('has no empty messages', () => {
    const flattenValues = (value: Record<string, unknown>): unknown[] =>
      Object.values(value).flatMap((child) =>
        child !== null && typeof child === 'object'
          ? flattenValues(child as Record<string, unknown>)
          : [child],
      );
    for (const value of [...flattenValues(fr), ...flattenValues(ar)]) {
      expect(String(value).trim().length).toBeGreaterThan(0);
    }
  });
});
