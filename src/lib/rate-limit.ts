/**
 * Minimal in-memory fixed-window rate limiter for a single-instance app.
 * Used to throttle repeated failed logins (brute-force hardening). State is
 * per-process; behind multiple instances, move this to a shared store.
 */

interface Entry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Entry>();

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

/** True if `key` has reached its limit within the current window. */
export function isRateLimited(key: string, opts: RateLimitOptions): boolean {
  const entry = buckets.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    buckets.delete(key);
    return false;
  }
  return entry.count >= opts.limit;
}

/** Record one failed attempt for `key`, starting a window if needed. */
export function recordFailure(key: string, opts: RateLimitOptions): void {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
    return;
  }
  entry.count += 1;
}

/** Clear the counter for `key` (e.g. after a successful login). */
export function resetLimit(key: string): void {
  buckets.delete(key);
}

/** Milliseconds until the window for `key` resets (0 if none). */
export function retryAfterMs(key: string): number {
  const entry = buckets.get(key);
  if (!entry) return 0;
  return Math.max(0, entry.resetAt - Date.now());
}

/** Test/maintenance helper: drop all counters. */
export function _clearAll(): void {
  buckets.clear();
}
