// app/core/test/providers/rate_limiter.test.ts

/**
 * Phase 12 — free-plan pacing. Unit tests for the shared
 * `RateLimiter` gate.
 *
 * The limiter is pure (no I/O, no framework) so it is tested in
 * isolation with fake timers. `Date.now()` and `setTimeout` are
 * both mocked by Vitest's fake timers, which is exactly what the
 * implementation relies on. Fake timers do not start at epoch 0,
 * so every assertion is relative to a captured `t0`.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { RateLimiter } from '@core/shared/utils/rate_limiter.class';

describe('RateLimiter — disabled (unlimited / paid plan)', () => {
  it('is disabled for a zero budget', () => {
    expect(new RateLimiter({ maxRequestsPerSecond: 0 }).enabled).toBe(false);
  });

  it('is disabled for a negative or non-finite budget', () => {
    expect(new RateLimiter({ maxRequestsPerSecond: -1 }).enabled).toBe(false);
    expect(new RateLimiter({ maxRequestsPerSecond: Number.NaN }).enabled).toBe(false);
  });

  it('resolves acquire() immediately when disabled', async () => {
    const limiter = new RateLimiter({ maxRequestsPerSecond: 0 });

    const started = Date.now();

    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();

    expect(Date.now() - started).toBe(0);
  });

  it('reports the configured limit', () => {
    expect(new RateLimiter({ maxRequestsPerSecond: 0 }).limit).toBe(0);
    expect(new RateLimiter({ maxRequestsPerSecond: 5 }).limit).toBe(5);
  });
});

describe('RateLimiter — enabled (free plan)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is enabled for a positive budget', () => {
    expect(new RateLimiter({ maxRequestsPerSecond: 1 }).enabled).toBe(true);
  });

  it('admits the first request without delay', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({ maxRequestsPerSecond: 1 });

    const t0 = Date.now();

    await limiter.acquire();

    expect(Date.now() - t0).toBe(0);
  });

  it('spaces two consecutive admissions by one second (1 rps)', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({ maxRequestsPerSecond: 1 });

    const t0 = Date.now();

    const first = limiter.acquire();
    await vi.advanceTimersByTimeAsync(0);
    await first;

    const second = limiter.acquire();

    // Still queued — the slot is not free yet.
    await vi.advanceTimersByTimeAsync(999);

    let settled = false;

    void second.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    // One more millisecond and the slot opens.
    await vi.advanceTimersByTimeAsync(1);
    await second;

    expect(settled).toBe(true);
    expect(Date.now() - t0).toBe(1000);
  });

  it('serializes concurrent callers instead of admitting them together', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({ maxRequestsPerSecond: 1 });

    const order: number[] = [];

    const a = limiter.acquire().then(() => order.push(1));
    const b = limiter.acquire().then(() => order.push(2));
    const c = limiter.acquire().then(() => order.push(3));

    await vi.advanceTimersByTimeAsync(3000);
    await Promise.all([a, b, c]);

    expect(order).toEqual([1, 2, 3]);
  });

  it('keeps a 2 rps budget at a 500 ms spacing', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({ maxRequestsPerSecond: 2 });

    const t0 = Date.now();

    await limiter.acquire();

    const second = limiter.acquire();
    await vi.advanceTimersByTimeAsync(499);
    await vi.advanceTimersByTimeAsync(1);
    await second;

    expect(Date.now() - t0).toBe(500);
  });

  it('lets a caller through immediately when the slot is already free', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({ maxRequestsPerSecond: 1 });

    await limiter.acquire();

    // The caller comes back long after the slot opened.
    await vi.advanceTimersByTimeAsync(5_000);

    const t0 = Date.now();

    const second = limiter.acquire();
    await vi.advanceTimersByTimeAsync(0);
    await second;

    expect(Date.now() - t0).toBe(0);
  });
});
