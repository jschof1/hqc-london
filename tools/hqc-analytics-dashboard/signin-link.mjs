#!/usr/bin/env node
// Creates or revokes a personal dashboard sign-in link. The link is a
// credential: it is written only to a private file (mode 0600) and never
// printed. The keys file holds hashes only and is what SIGNIN_KEYS is set to.
//
//   node tools/hqc-analytics-dashboard/signin-link.mjs add --name Pedro --email pedro@example.com \
//     --origin https://analytics.example.com --keys <private keys.json> --out <private link file>
//   node tools/hqc-analytics-dashboard/signin-link.mjs revoke --hash <64 hex> --keys <private keys.json>
//
// Then: npx wrangler secret put SIGNIN_KEYS --config tools/hqc-analytics-dashboard/wrangler.jsonc < <keys.json>

import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

function args(argv) {
  const out = { command: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    if (!argv[i]?.startsWith('--') || argv[i + 1] === undefined) throw new Error(`Unexpected argument ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

function readKeys(file) {
  if (!existsSync(file)) return {};
  const keys = JSON.parse(readFileSync(file, 'utf8'));
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error(`${file} is not a JSON object`);
  return keys;
}

function writePrivate(file, text) {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, text, { mode: 0o600, flag: 'wx' });
  renameSync(temp, file);
}

const opts = args(process.argv.slice(2));
if (!opts.keys) throw new Error('--keys <private keys.json> is required');
const keys = readKeys(opts.keys);

if (opts.command === 'add') {
  const origin = new URL(opts.origin ?? '');
  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username) throw new Error('--origin must be a bare https origin');
  if (!opts.name || !opts.out) throw new Error('--name and --out are required');
  if (existsSync(opts.out)) throw new Error(`${opts.out} already exists; choose a new file`);
  const key = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(key).digest('hex');
  keys[hash] = { name: opts.name, ...(opts.email ? { email: opts.email.trim().toLowerCase() } : {}) };
  writeFileSync(opts.out, `${origin.origin}/signin/${key}\n`, { mode: 0o600, flag: 'wx' });
  writePrivate(opts.keys, `${JSON.stringify(keys, null, 2)}\n`);
  console.log(`Added ${opts.name} (hash ${hash}). Link written to ${opts.out}. Update SIGNIN_KEYS from ${opts.keys}.`);
} else if (opts.command === 'revoke') {
  if (!opts.hash || !keys[opts.hash]) throw new Error('--hash must be a hash in the keys file');
  delete keys[opts.hash];
  writePrivate(opts.keys, `${JSON.stringify(keys, null, 2)}\n`);
  console.log(`Removed ${opts.hash}. Update SIGNIN_KEYS from ${opts.keys} to end its sessions.`);
} else {
  throw new Error('Use add or revoke');
}
