#!/usr/bin/env node
// Creates or revokes a personal dashboard sign-in link. The link is a
// credential: it is written only to a private file (mode 0600) and never
// printed. The keys file holds hashes only and is what SIGNIN_KEYS is set to.
// The key sits after "#" in the link, so browsers never send it to the server.
//
//   node tools/hqc-analytics-dashboard/signin-link.mjs add --name Pedro [--email pedro@example.com] \
//     --origin https://analytics.example.com --keys <private keys.json> --out <private link file>
//   node tools/hqc-analytics-dashboard/signin-link.mjs revoke --hash <64 hex> --keys <private keys.json>
//
// Then: npx wrangler secret put SIGNIN_KEYS --config tools/hqc-analytics-dashboard/wrangler.jsonc < <keys.json>

import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const HASH = /^[a-f0-9]{64}$/;

function args(argv) {
  const out = { command: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    if (!argv[i]?.startsWith('--') || argv[i + 1] === undefined) throw new Error(`Unexpected argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

// The same rules the Worker applies: every entry needs a hash and a non-blank name or email.
function validate(keys, file) {
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error(`${file} is not a JSON object`);
  for (const [hash, person] of Object.entries(keys)) {
    const label = [person?.email, person?.name].find(v => typeof v === 'string' && v.trim());
    if (!HASH.test(hash) || !label) throw new Error(`${file} has an invalid entry ${hash.slice(0, 12)}`);
  }
  return keys;
}

function writePrivate(file, text) {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, text, { mode: 0o600, flag: 'wx' });
  renameSync(temp, file);
}

const opts = args(process.argv.slice(2));
if (!opts.keys) throw new Error('--keys <private keys.json> is required');

// One change at a time: the lock covers the whole read, change and write, so a
// concurrent add cannot bring back a hash another run has just revoked.
const lock = `${opts.keys}.lock`;
try { writeFileSync(lock, String(process.pid), { mode: 0o600, flag: 'wx' }); } catch {
  throw new Error(`${lock} exists: another change is in progress, or remove it if a previous run stopped`);
}
try {
  const keys = validate(existsSync(opts.keys) ? JSON.parse(readFileSync(opts.keys, 'utf8')) : {}, opts.keys);
  if (opts.command === 'add') {
    const origin = new URL(opts.origin ?? '');
    if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username) throw new Error('--origin must be a bare https origin');
    const name = (opts.name ?? '').trim();
    const email = (opts.email ?? '').trim().toLowerCase();
    if (!name || !opts.out) throw new Error('--name (not blank) and --out are required');
    if (existsSync(opts.out)) throw new Error(`${opts.out} already exists; choose a new file`);
    const key = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(key).digest('hex');
    keys[hash] = { name, ...(email ? { email } : {}) };
    validate(keys, opts.keys);
    writeFileSync(opts.out, `${origin.origin}/signin#${key}\n`, { mode: 0o600, flag: 'wx' });
    writePrivate(opts.keys, `${JSON.stringify(keys, null, 2)}\n`);
    console.log(`Added ${name} (hash ${hash}). Link written to ${opts.out}. Update SIGNIN_KEYS from ${opts.keys}.`);
  } else if (opts.command === 'revoke') {
    if (!opts.hash || !Object.hasOwn(keys, opts.hash)) throw new Error('--hash must be a hash in the keys file');
    delete keys[opts.hash];
    writePrivate(opts.keys, `${JSON.stringify(keys, null, 2)}\n`);
    const note = Object.keys(keys).length ? '' : ' No links remain: the dashboard refuses everyone until one is added.';
    console.log(`Removed ${opts.hash}. Update SIGNIN_KEYS from ${opts.keys} to end its sessions.${note}`);
  } else {
    throw new Error('Use add or revoke');
  }
} finally {
  rmSync(lock, { force: true });
}
