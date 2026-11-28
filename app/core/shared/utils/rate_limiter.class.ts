// app/core/shared/utils/rate_limiter.class.ts

/**
 * Minimum-spacing gate for outbound requests.
 *
 * Why
 * ---
 *
 * Some RPC endpoints (public / "free" plans) accept **one request
 * per second** and reject anything faster — the client sees
 * `429 Too Many Requests` or a transport-level error. Which plan
 * an endpoint belongs to is not knowable from the code, so the
 * budget is a configuration knob (see
 * `app/core/providers/rpc/rpc_rate_limit.util.ts`).
 *
 * How
 * ---
 *
 * `acquire()` resolves once the caller is allowed to issue its
 * request. Consecutive admissions are spaced by at least
 * `1000 / maxRequestsPerSecond` milliseconds. The gate serializes
 * the *admission*, not the request itself — so requests still
 * overlap on the wire, only their **start** times are paced.
 * That keeps the "one request in each second" contract of a free
 * plan while preserving parallelism for the (unlimited) default.
 *
 * Pure and dependency-free: no I/O, no framework, no imports.
 * Shared by every provider that needs to shape its outbound
 * traffic.
 */
export class RateLimiter {
  /** Minimum spacing between two admissions, in milliseconds. */
  private readonly minIntervalMs: number;

  /** The configured budget, in requests per second. */
  private readonly maxRequestsPerSecond: number;

  /**
   * Timestamp (ms) of the most recently admitted request.
   * `Number.NEGATIVE_INFINITY` means "nothing admitted yet", so
   * the very first request goes through untouched.
   */
  private lastAdmittedAt = Number.NEGATIVE_INFINITY;

  /**
   * Tail of the admission chain. Every `acquire()` links onto it,
   * which guarantees that admissions are granted one at a time and
   * in call order — otherwise two concurrent callers could both
   * compute the same wait and be admitted simultaneously.
   */
  private tail: Promise<void> = Promise.resolve();

  constructor(opts: { maxRequestsPerSecond: number }) {
    const rps = opts.maxRequestsPerSecond;

    this.maxRequestsPerSecond = Number.isFinite(rps) && rps > 0 ? rps : 0;
    this.minIntervalMs = this.maxRequestsPerSecond > 0
      ? 1000 / this.maxRequestsPerSecond
      : 0;
  }

  /** `true` when the limiter actually paces anything. */
  get enabled(): boolean {
    return this.minIntervalMs > 0;
  }

  /** The configured budget, in requests per second. `0` = unlimited. */
  get limit(): number {
    return this.maxRequestsPerSecond;
  }

  /**
   * Wait until the caller may issue its request, then admit it.
   *
   * Resolves immediately when the limiter is disabled (the
   * unlimited / paid-plan default).
   */
  async acquire(): Promise<void> {
    if (!this.enabled) {
      return;
    }

    // Take a ticket. `previous` is the ticket of the caller ahead
    // of us; we wait for it to be released before computing our
    // own delay.
    const previous = this.tail;

    let release: () => void = () => {};

    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;

    const waitMs = this.lastAdmittedAt + this.minIntervalMs - Date.now();

    if (waitMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }

    this.lastAdmittedAt = Date.now();

    release();
  }
}
