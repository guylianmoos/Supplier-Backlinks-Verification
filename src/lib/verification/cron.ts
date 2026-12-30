/**
 * Scheduled re-verification trigger authorization.
 *
 * A scheduler (e.g. Vercel Cron, a GitHub Action, or system cron) hits the
 * verification endpoint with no user session, authenticating instead with a
 * shared secret in the `Authorization: Bearer <secret>` header — the same shape
 * Vercel Cron sends when `CRON_SECRET` is set. These helpers are pure so the
 * authorization decision is unit tested without the network.
 */

/** Constant-time string compare (avoids leaking the secret via timing). The
 *  early length check can leak length, which is an acceptable tradeoff here. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Pull the token out of an `Authorization: Bearer <token>` header. */
export function extractBearer(
  authHeader: string | null | undefined
): string | null {
  if (!authHeader) return null;
  const m = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return m ? m[1].trim() : null;
}

/**
 * Authorize a scheduled trigger. Fails closed: if no secret is configured in
 * the environment, no bearer token can ever authorize (prevents an
 * unauthenticated cron endpoint in a misconfigured deploy).
 */
export function isCronAuthorized(
  authHeader: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (!secret) return false;
  const token = extractBearer(authHeader);
  if (!token) return false;
  return constantTimeEqual(token, secret);
}
