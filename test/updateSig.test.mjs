// ADR 034 / HANDOFF Part 13 scenario 15: a tampered latest.yml (bad minisign signature) is refused.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const crypto = require('crypto');
const sig = require('../electron/core/updateSig.cjs');

const HASH = 'q1V3ZbXq0dJx2mZb3m3X0pS6l7vOqvGQk3Cw7m1j8e5nM2h6c5Y2p4Q8j7a0b1c2d3e4f5g6h7i8j9k0l1m2n3o4==';
const YML = `version: 1.0.2
files:
  - url: Inkwright-Setup-1.0.2.exe
    sha512: ${HASH}
    size: 123456
path: Inkwright-Setup-1.0.2.exe
sha512: ${HASH}
releaseDate: '2026-12-08T10:00:00.000Z'
`;
const INFO = { version: '1.0.2', sha512: HASH, files: [{ sha512: HASH }] };

function key() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const keyId = crypto.randomBytes(8);
  return { privateKey, keyId, pub: sig.publicKeyText(publicKey, keyId) };
}
const k = key();
const good = sig.sign(YML, k.privateKey, k.keyId, 'Inkwright 1.0.2 latest.yml');
const release = (/** @type {Record<string, string>} */ files) => async (/** @type {string} */ name) => files[name] ?? '';

test('a correctly signed latest.yml is accepted', async () => {
  assert.deepEqual(sig.verify(YML, good, k.pub), { ok: true, trusted: 'Inkwright 1.0.2 latest.yml' });
  assert.deepEqual(await sig.checkUpdate(INFO, release({ 'latest.yml': YML, 'latest.yml.minisig': good }), k.pub), { ok: true });
});

test('scenario 15: a tampered latest.yml is refused', async () => {
  const evil = YML.replace(/sha512: q1V3/g, 'sha512: EVIL');
  const r = await sig.checkUpdate({ ...INFO, sha512: 'EVIL' }, release({ 'latest.yml': evil, 'latest.yml.minisig': good }), k.pub);
  assert.equal(r.ok, false);
  assert.match(r.reason, /does not match/);
});

test('an installer that is not the signed one is refused, even with a valid signature', async () => {
  const r = await sig.checkUpdate({ ...INFO, sha512: 'OTHER', files: [{ sha512: 'OTHER' }] }, release({ 'latest.yml': YML, 'latest.yml.minisig': good }), k.pub);
  assert.equal(r.ok, false);
  assert.match(r.reason, /not the one the signature covers/);
});

test('a missing signature, another key, or a changed trusted comment is refused', async () => {
  assert.match((await sig.checkUpdate(INFO, release({ 'latest.yml': YML }), k.pub)).reason, /no signature/);
  const other = key();
  assert.match(sig.verify(YML, sig.sign(YML, other.privateKey, other.keyId, 'x'), k.pub).reason, /different key/);
  // same key id, different key: the signature check catches it
  assert.match(sig.verify(YML, sig.sign(YML, other.privateKey, k.keyId, 'x'), k.pub).reason, /does not match/);
  assert.match(sig.verify(YML, good.replace('trusted comment: Inkwright', 'trusted comment: Evil'), k.pub).reason, /comment was changed/);
  assert.equal(sig.verify(YML, 'garbage', k.pub).ok, false);
});

test('the signed version must be the version that was downloaded', async () => {
  const r = await sig.checkUpdate({ ...INFO, version: '9.9.9' }, release({ 'latest.yml': YML, 'latest.yml.minisig': good }), k.pub);
  assert.equal(r.ok, false);
});

test('a download error is a refusal, never an install', async () => {
  const r = await sig.checkUpdate(INFO, async () => { throw new Error('offline'); }, k.pub);
  assert.equal(r.ok, false);
  assert.match(r.reason, /offline/);
});

test('minisign byte layout: public key "Ed"+id+key (42 bytes), signature "Ed"+id+sig (74 bytes)', () => {
  // Not checked against the minisign program itself (not installed here); the layout follows its documentation.
  const pub = sig.publicKeyText(crypto.createPublicKey(k.privateKey), k.keyId);
  const s = sig.sign('hello\n', k.privateKey, k.keyId, 't');
  const raw = Buffer.from(s.split('\n')[1], 'base64');
  assert.equal(raw.length, 74);
  assert.equal(raw.subarray(0, 2).toString('latin1'), 'Ed');
  assert.ok(raw.subarray(2, 10).equals(k.keyId));
  assert.equal(Buffer.from(pub.split('\n')[1], 'base64').length, 42);
});

test('prehashed "ED" signatures (the minisign default) verify when BLAKE2b is available', () => {
  const data = Buffer.from(YML);
  const s = crypto.sign(null, crypto.createHash('blake2b512').update(data).digest(), k.privateKey);
  const g = crypto.sign(null, Buffer.concat([s, Buffer.from('t')]), k.privateKey);
  const text = `untrusted comment: x\n${Buffer.concat([Buffer.from('ED', 'latin1'), k.keyId, s]).toString('base64')}\ntrusted comment: t\n${g.toString('base64')}\n`;
  assert.equal(sig.verify(data, text, k.pub).ok, true);
  assert.equal(sig.verify(Buffer.from(YML + ' '), text, k.pub).ok, false);
});
