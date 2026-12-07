// The release key for update signatures (ADR 034). Node built-ins only.
//
//   node scripts/update-key.mjs new  <secret-key-file>              makes a key pair; the public key goes to resources/update-key.pub
//   node scripts/update-key.mjs sign <secret-key-file> [latest.yml] writes latest.yml.minisig next to latest.yml
//
// The secret key file is encrypted with the passphrase in INKWRIGHT_KEY_PASS. Keep it OFF this repo and off GitHub
// (a USB stick or a password manager): whoever has it can sign updates for every Inkwright install.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const require = createRequire(import.meta.url);
const sig = require('../electron/core/updateSig.cjs');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const PUB = process.env.INKWRIGHT_UPDATE_PUB || path.join(root, 'resources', 'update-key.pub');   // override: tests only
const [cmd, keyFile, target = path.join(root, 'release', 'latest.yml')] = process.argv.slice(2);
const pass = process.env.INKWRIGHT_KEY_PASS || '';
const fail = (/** @type {string} */ m) => { console.error(m); process.exit(1); };

if (!keyFile || !['new', 'sign'].includes(cmd)) fail('Usage: node scripts/update-key.mjs new|sign <secret-key-file> [latest.yml]');
if (pass.length < 12) fail('Set INKWRIGHT_KEY_PASS to a passphrase of at least 12 characters.');
if (path.resolve(keyFile).startsWith(root + path.sep)) fail('Keep the secret key outside the repository folder.');

if (cmd === 'new') {
  if (fs.existsSync(keyFile)) fail(`${keyFile} already exists; not overwriting a key.`);
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const keyId = crypto.randomBytes(8);
  fs.writeFileSync(keyFile, JSON.stringify({ keyId: keyId.toString('hex'),
    key: privateKey.export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase: pass }) }, null, 2), { flag: 'wx' });
  fs.writeFileSync(PUB, sig.publicKeyText(publicKey, keyId));
  console.log(`Secret key: ${keyFile}\nPublic key: ${PUB} (commit this file)`);
} else {
  const k = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const privateKey = crypto.createPrivateKey({ key: k.key, format: 'pem', passphrase: pass });
  const data = fs.readFileSync(target);
  const version = (String(data).match(/^version:\s*['"]?([^'"\s]+)/m) || [])[1] || '?';
  const out = sig.sign(data, privateKey, Buffer.from(k.keyId, 'hex'), `Inkwright ${version} latest.yml, signed ${new Date().toISOString().slice(0, 10)}`);
  const check = sig.verify(data, out, fs.readFileSync(PUB, 'utf8'));
  if (!check.ok) fail(`The signature doesn't verify with resources/update-key.pub (${check.reason}). Wrong key file?`);
  fs.writeFileSync(`${target}.minisig`, out);
  console.log(`Wrote ${target}.minisig. Upload it to the GitHub release next to latest.yml.`);
}
