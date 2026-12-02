/**
 * Verifies ES256 OIDC JWTs (`id_token` and Back-Channel Logout `logout_token`) against
 * login.2earl.com's JWKS over the `AUTH_SERVER` Service Binding, with zero external dependencies.
 */

export interface LogoutTokenClaims {
  sub: string | null;
  sid: string | null;
}

const fromBase64url = (value: string): Uint8Array => {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

const parseJson = (b64: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64url(b64)));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

async function fetchJwks(env: {
  AUTH_SERVER: Fetcher;
  AUTHORIZATION_SERVER: string;
}): Promise<JsonWebKey[]> {
  const response = await env.AUTH_SERVER.fetch(`${env.AUTHORIZATION_SERVER}/.well-known/jwks.json`);
  if (!response.ok) return [];
  const body = (await response.json().catch(() => null)) as { keys?: JsonWebKey[] } | null;
  return Array.isArray(body?.keys) ? body.keys : [];
}

async function verifyEs256(
  env: { AUTH_SERVER: Fetcher; AUTHORIZATION_SERVER: string },
  token: string,
): Promise<{ header: Record<string, unknown>; payload: Record<string, unknown> } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  const header = parseJson(h);
  const payload = parseJson(p);
  if (!header || !payload || header.alg !== 'ES256') return null;

  const keys = await fetchJwks(env);
  const sig = fromBase64url(s);
  const input = new TextEncoder().encode(`${h}.${p}`);
  const kid = typeof header.kid === 'string' ? header.kid : null;

  for (const jwk of keys) {
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') continue;
    if (kid && (jwk as { kid?: unknown }).kid && (jwk as { kid?: unknown }).kid !== kid) continue;
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
      if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, input)) {
        return { header, payload };
      }
    } catch {
      // Try next announced key.
    }
  }
  return null;
}

/** Extracts `sub` and `sid` from a verified OIDC `id_token` (or null if invalid). */
export async function verifyIdToken(
  env: { AUTH_SERVER: Fetcher; AUTHORIZATION_SERVER: string },
  token: string,
  audience: string,
  now: number,
): Promise<{ sub: string; sid: string | null } | null> {
  const verified = await verifyEs256(env, token);
  if (!verified) return null;
  const { payload } = verified;
  if (payload.iss !== env.AUTHORIZATION_SERVER) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(audience)) return null;
  if (typeof payload.exp === 'number' && now > payload.exp + 30) return null;
  if (typeof payload.sub !== 'string' || !payload.sub) return null;
  const sid = typeof payload.sid === 'string' && payload.sid ? payload.sid : null;
  return { sub: payload.sub, sid };
}

const BACKCHANNEL_LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

/** Verifies an OIDC Back-Channel Logout 1.0 `logout_token` (`typ: logout+jwt`). */
export async function verifyLogoutToken(
  env: { AUTH_SERVER: Fetcher; AUTHORIZATION_SERVER: string },
  token: string,
  audience: string,
  now: number,
): Promise<LogoutTokenClaims | null> {
  const verified = await verifyEs256(env, token);
  if (!verified) return null;
  const { header, payload } = verified;
  if (header.typ !== 'logout+jwt') return null;
  if (payload.iss !== env.AUTHORIZATION_SERVER) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(audience)) return null;
  if ('nonce' in payload) return null;
  if (typeof payload.iat !== 'number' || payload.iat > now + 300) return null;
  if (typeof payload.exp === 'number' && now > payload.exp + 30) return null;
  const events = payload.events as Record<string, unknown> | undefined;
  if (
    !events ||
    typeof events[BACKCHANNEL_LOGOUT_EVENT] !== 'object' ||
    events[BACKCHANNEL_LOGOUT_EVENT] === null
  ) {
    return null;
  }
  const sub = typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  const sid = typeof payload.sid === 'string' && payload.sid ? payload.sid : null;
  if (!sub && !sid) return null;
  return { sub, sid };
}
