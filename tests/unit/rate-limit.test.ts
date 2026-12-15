import { describe, expect, it } from 'vitest';
import { rateLimit, resetRateLimits } from '@/lib/rate-limit';

describe('rateLimit', () => {
  it('allows a fixed number of attempts per window and reports retry time', () => {
    resetRateLimits();
    const now = 1_000_000;
    expect(rateLimit('ip-1', 2, 60_000, now).ok).toBe(true);
    expect(rateLimit('ip-1', 2, 60_000, now + 1).ok).toBe(true);
    const blocked = rateLimit('ip-1', 2, 60_000, now + 2);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBe(60_000 - 2);
    expect(rateLimit('ip-1', 2, 60_000, now + 60_001).ok).toBe(true);
  });

  it('keeps buckets separate per key', () => {
    resetRateLimits();
    expect(rateLimit('a', 1, 1_000, 0).ok).toBe(true);
    expect(rateLimit('a', 1, 1_000, 1).ok).toBe(false);
    expect(rateLimit('b', 1, 1_000, 1).ok).toBe(true);
  });
});
