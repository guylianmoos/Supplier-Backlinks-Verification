/**
 * Resolve the JWT signing/verification secret.
 *
 * Security: tokens are HS256-signed, so the secret is the only thing standing
 * between a visitor and a forged admin session. If `AUTH_SECRET` is unset we
 * must NOT silently fall back to a public default in production — that would
 * let anyone mint a valid admin token. So:
 *   - production + unset  -> throw (fail closed; the app refuses to auth)
 *   - dev/test + unset     -> a clearly-labelled dev default, warned once
 *
 * Called per request (not at module load) so a build without the env var
 * doesn't fail; the loud failure happens at runtime where it's actionable.
 */
let warned = false;

export function getAuthSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (secret) return new TextEncoder().encode(secret);

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET is not set. Refusing to use the insecure development " +
        "default in production — set AUTH_SECRET to a long random string."
    );
  }

  if (!warned) {
    warned = true;
    console.warn(
      "[auth] AUTH_SECRET is not set; using an insecure development default. " +
        "Set AUTH_SECRET before deploying."
    );
  }
  return new TextEncoder().encode("dev-secret");
}
