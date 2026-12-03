// Cloudflare Access verification. Every request must carry a valid Access
// application token for the configured team, application audience and an
// allowlisted email. Anything missing, malformed or unverifiable is refused.

const TEAM_PATTERN = /^[a-z0-9-]{1,63}\.cloudflareaccess\.com$/;
const AUD_PATTERN = /^[a-f0-9]{64}$/;
const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const JWKS_TTL_MS = 60 * 60 * 1000;
const FORCED_REFRESH_MS = 30 * 1000;
const CLOCK_SKEW_S = 60;
const MAX_TOKEN_LENGTH = 8192;

let jwksCache = new Map();

export function resetJwksCache() {
  jwksCache = new Map();
}

export function accessConfig(env = {}) {
  const team = String(env.ACCESS_TEAM_DOMAIN ?? '').trim().toLowerCase();
  const aud = String(env.ACCESS_AUD ?? '').trim().toLowerCase();
  const emails = String(env.ALLOWED_EMAILS ?? '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!TEAM_PATTERN.test(team) || !AUD_PATTERN.test(aud) || !emails.length || !emails.every(e => EMAIL_PATTERN.test(e))) {
    return null;
  }
  return { team, aud, issuer: `https://${team}`, certs: `https://${team}/cdn-cgi/access/certs`, emails: new Set(emails) };
}

function decodeSegment(segment) {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) throw new Error('segment');
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const decodeJson = segment => JSON.parse(new TextDecoder().decode(decodeSegment(segment)));

async function signingKeys(config, fetchImpl, now, force) {
  const cached = jwksCache.get(config.certs);
  if (cached && !force && now - cached.at < JWKS_TTL_MS) return cached.keys;
  if (cached && force && now - cached.at < FORCED_REFRESH_MS) return cached.keys;
  const response = await fetchImpl(config.certs, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('certs');
  const body = await response.json();
  if (!Array.isArray(body?.keys)) throw new Error('certs');
  const keys = new Map();
  for (const jwk of body.keys) {
    if (jwk?.kty === 'RSA' && typeof jwk.kid === 'string' && typeof jwk.n === 'string' && typeof jwk.e === 'string') {
      keys.set(jwk.kid, { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true });
    }
  }
  jwksCache.set(config.certs, { at: now, keys });
  return keys;
}

const deny = (status, reason) => ({ ok: false, status, reason });

export async function verifyAccess(request, env, { fetchImpl = fetch, now = Date.now() } = {}) {
  const config = accessConfig(env);
  if (!config) return deny(503, 'not_configured');
  const token = request.headers.get('cf-access-jwt-assertion') ?? '';
  if (!token || token.length > MAX_TOKEN_LENGTH) return deny(403, 'missing');
  const parts = token.split('.');
  if (parts.length !== 3) return deny(403, 'malformed');

  let header;
  let claims;
  let signature;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
    signature = decodeSegment(parts[2]);
  } catch {
    return deny(403, 'malformed');
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims || typeof claims !== 'object') {
    return deny(403, 'malformed');
  }

  let jwk;
  try {
    jwk = (await signingKeys(config, fetchImpl, now, false)).get(header.kid)
      ?? (await signingKeys(config, fetchImpl, now, true)).get(header.kid);
  } catch {
    return deny(503, 'certs_unavailable');
  }
  if (!jwk) return deny(403, 'unknown_key');

  let valid = false;
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch {
    valid = false;
  }
  if (!valid) return deny(403, 'signature');

  const seconds = Math.floor(now / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== config.issuer) return deny(403, 'issuer');
  if (!audiences.includes(config.aud)) return deny(403, 'audience');
  if (typeof claims.exp !== 'number' || claims.exp <= seconds) return deny(403, 'expired');
  if (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || claims.nbf > seconds + CLOCK_SKEW_S)) return deny(403, 'not_yet_valid');
  if (claims.iat !== undefined && (typeof claims.iat !== 'number' || claims.iat > seconds + CLOCK_SKEW_S)) return deny(403, 'not_yet_valid');
  if (claims.type !== undefined && claims.type !== 'app') return deny(403, 'token_type');
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email || !config.emails.has(email)) return deny(403, 'email');
  return { ok: true, email };
}
