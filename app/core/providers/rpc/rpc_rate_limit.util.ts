// app/core/providers/rpc/rpc_rate_limit.util.ts

/**
 * Outbound RPC request budget.
 *
 * The app talks to a chain through one `IRpcProvider` per chain,
 * and every provider can point at a different endpoint — a public
 * (free) one or a personal / paid one. Free endpoints typically
 * allow **one request per second**; paid ones are effectively
 * unlimited. The app can't probe an endpoint to find out which it
 * is, so the budget comes from configuration.
 *
 * Configuration
 * -------------
 *
 * A single environment variable drives it:
 *
 * ```
 * NUXT_PUBLIC_RPC_MAX_REQUESTS_PER_SECOND=free
 * ```
 *
 * Accepted values:
 *
 * | value                    | meaning                                  |
 * | ------------------------ | ---------------------------------------- |
 * | unset / empty            | unlimited (default — current behaviour)  |
 * | `free` / `public`         | 1 request per second                     |
 * | `unlimited` / `paid` / `off` | unlimited                            |
 * | a positive number         | that many requests per second            |
 *
 * The value is read once at app boot (see `app/plugins/core.client.ts`)
 * and threaded down to every `RpcProvider` as a plain number, so
 * the Core never touches `process.env` / `import.meta.env`.
 */

/** Requests per second granted on a free (public) RPC plan. */
export const FREE_PLAN_MAX_REQUESTS_PER_SECOND = 1;

/** Requests per second granted on an unlimited (paid / private) plan. */
export const UNLIMITED_MAX_REQUESTS_PER_SECOND = 0;

/**
 * Normalize a configured value into a requests-per-second number.
 *
 * - `undefined` / `null` / `''` → unlimited (the default).
 * - `'free'` / `'public'` → {@link FREE_PLAN_MAX_REQUESTS_PER_SECOND}.
 * - `'unlimited'` / `'paid'` / `'off'` / `'none'` → unlimited.
 * - A number → that many requests per second (`0` = unlimited).
 * - Anything unparseable → unlimited, so a typo never silently
 *   throttles the app into a crawl.
 *
 * Fractional values are kept: `0.5` means "one request every two
 * seconds".
 */
export function parseMaxRequestsPerSecond(
  raw: string | number | undefined | null,
): number {
  if (raw === undefined || raw === null) {
    return UNLIMITED_MAX_REQUESTS_PER_SECOND;
  }

  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : UNLIMITED_MAX_REQUESTS_PER_SECOND;
  }

  const value = raw.trim().toLowerCase();

  if (value === '') {
    return UNLIMITED_MAX_REQUESTS_PER_SECOND;
  }

  if (value === 'free' || value === 'public') {
    return FREE_PLAN_MAX_REQUESTS_PER_SECOND;
  }

  if (
    value === 'unlimited'
    || value === 'paid'
    || value === 'off'
    || value === 'none'
  ) {
    return UNLIMITED_MAX_REQUESTS_PER_SECOND;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return UNLIMITED_MAX_REQUESTS_PER_SECOND;
  }

  return parsed;
}
