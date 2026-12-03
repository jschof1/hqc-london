// Personal sign-in links. Each person gets a private link /signin/<key>.
// Opening it once sets a signed, HttpOnly session cookie that lasts 400 days
// and is renewed when the dashboard is used, so they are not asked to sign in
// again on that device.
//
// SIGNIN_KEYS (secret): JSON object mapping the SHA-256 hex of each link key to
//   who it belongs to, e.g. { "<64 hex>": { "name": "Pedro", "email": "..." } }.
//   Only hashes are stored, so the secret never contains a working link.
//   Removing a hash ends every session made from that link at once.
// SESSION_SECRET (secret): at least 32 characters, signs session cookies with
//   HMAC-SHA256. Changing it signs everyone out.
//
// Anything missing, malformed or unverifiable is refused.

export const COOKIE = '__Host-hqc_session';
export const MAX_AGE_S = 400 * 24 * 60 * 60;
const RENEW_AFTER_S = 24 * 60 * 60;
const KEY_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const MAX_COOKIE_LENGTH = 1024;
const enc = new TextEncoder();

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function fromB64url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('segment');
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export async function sha256Hex(value) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value)));
  return [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const clean = value => (typeof value === 'string' ? value.trim().slice(0, 120) : '');

export function sessionConfig(env = {}) {
  const secret = String(env.SESSION_SECRET ?? '');
  if (secret.length < 32) return null;
  let parsed;
  try { parsed = JSON.parse(String(env.SIGNIN_KEYS ?? '')); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const people = new Map();
  for (const [hash, person] of Object.entries(parsed)) {
    if (!HASH_PATTERN.test(hash) || !person || typeof person !== 'object') return null;
    const label = clean(person.email).toLowerCase() || clean(person.name);
    if (!label) return null;
    people.set(hash, label);
  }
  if (!people.size) return null;
  return { secret, people };
}

async function cookieValue(config, sub, now) {
  const payload = b64url(enc.encode(JSON.stringify({ sub, exp: Math.floor(now / 1000) + MAX_AGE_S })));
  return `${payload}.${b64url(await hmac(config.secret, payload))}`;
}

const setCookie = value => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_S}`;
export const CLEAR_COOKIE = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function readCookie(request) {
  const header = request.headers.get('cookie') ?? '';
  const values = header.split(/;\s*/).filter(part => part.startsWith(`${COOKIE}=`)).map(part => part.slice(COOKIE.length + 1));
  return values.length === 1 ? values[0] : '';
}

const deny = (status, reason) => ({ ok: false, status, reason });

/** Checks the session cookie. On success, `renew` holds a fresh Set-Cookie once the session is more than a day old. */
export async function verifySession(request, env, { now = Date.now() } = {}) {
  const config = sessionConfig(env);
  if (!config) return deny(503, 'not_configured');
  const raw = readCookie(request);
  if (!raw || raw.length > MAX_COOKIE_LENGTH) return deny(403, 'missing');
  const parts = raw.split('.');
  if (parts.length !== 2) return deny(403, 'malformed');
  let claims;
  try {
    if (!sameBytes(await hmac(config.secret, parts[0]), fromB64url(parts[1]))) return deny(403, 'signature');
    claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
  } catch {
    return deny(403, 'malformed');
  }
  const seconds = Math.floor(now / 1000);
  if (!claims || typeof claims.sub !== 'string' || typeof claims.exp !== 'number') return deny(403, 'malformed');
  if (claims.exp <= seconds || claims.exp > seconds + MAX_AGE_S + 60) return deny(403, 'expired');
  const who = config.people.get(claims.sub);
  if (!who) return deny(403, 'revoked');
  const renew = claims.exp - seconds < MAX_AGE_S - RENEW_AFTER_S ? setCookie(await cookieValue(config, claims.sub, now)) : null;
  return { ok: true, email: who, renew };
}

/** For GET /signin/<key>: a Set-Cookie header for a valid link, or a refusal. */
export async function signIn(key, env, { now = Date.now() } = {}) {
  const config = sessionConfig(env);
  if (!config) return deny(503, 'not_configured');
  if (!KEY_PATTERN.test(key)) return deny(403, 'malformed');
  const sub = await sha256Hex(key);
  if (!config.people.has(sub)) return deny(403, 'unknown_link');
  return { ok: true, cookie: setCookie(await cookieValue(config, sub, now)) };
}
