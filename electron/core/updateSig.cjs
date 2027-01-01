// Update signature check (HANDOFF Part 3 item 6, Part 13 scenario 15; ADR 034). Until the installer is code-signed,
// the only thing tying an update to the author is `latest.yml`, which electron-updater uses to check the installer's
// SHA-512. Each release also carries `latest.yml.minisig`, a minisign signature made with the author's offline key;
// the public key ships in resources/update-key.pub. An update is installed only if the signature is valid AND the
// signed latest.yml names the same installer hash electron-updater downloaded and checked.
//
// Format: https://jedisct1.github.io/minisign/ (public key "Ed" + key id + 32-byte key; signature "Ed"/"ED" + key id
// + 64-byte signature, then a trusted comment covered by a second "global" signature). Node's built-in Ed25519 only.
const crypto = require('crypto');

/** The base64 payload of a minisign file: the first line that isn't a comment. @param {string} text */
function payload(text) {
  const line = String(text || '').split(/\r?\n/).map(l => l.trim()).find(l => l && !/^(untrusted|trusted) comment:/i.test(l));
  return line ? Buffer.from(line, 'base64') : Buffer.alloc(0);
}

/** @param {string} text @returns {{ keyId: Buffer, key: crypto.KeyObject }} */
function parsePublicKey(text) {
  const b = payload(text);
  if (b.length !== 42 || b.subarray(0, 2).toString('latin1') !== 'Ed') throw new Error('Not a minisign public key.');
  const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b.subarray(10).toString('base64url') }, format: 'jwk' });
  return { keyId: b.subarray(2, 10), key };
}

/**
 * Verifies a minisign signature of `data`. Never throws: returns why it failed.
 * @param {Buffer | string} data @param {string} sigText @param {string} pubText
 * @returns {{ ok: true, trusted: string } | { ok: false, reason: string }}
 */
function verify(data, sigText, pubText) {
  try {
    const { keyId, key } = parsePublicKey(pubText);
    const lines = String(sigText || '').split(/\r?\n/);
    const sig = payload(sigText);
    if (sig.length !== 74) return { ok: false, reason: 'the signature file is damaged' };
    const alg = sig.subarray(0, 2).toString('latin1');
    if (!sig.subarray(2, 10).equals(keyId)) return { ok: false, reason: 'it was signed with a different key' };
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    let msg;
    if (alg === 'Ed') msg = body;
    else if (alg === 'ED') {
      try { msg = crypto.createHash('blake2b512').update(body).digest(); } catch { return { ok: false, reason: 'this signature type is not supported here' }; }
    } else return { ok: false, reason: 'unknown signature type' };
    if (!crypto.verify(null, msg, key, sig.subarray(10))) return { ok: false, reason: 'the signature does not match the file' };
    const ti = lines.findIndex(l => /^trusted comment: /.test(l));
    if (ti < 0) return { ok: false, reason: 'the signature has no trusted comment' };
    const trusted = /** @type {string} */ (lines[ti]).slice('trusted comment: '.length);
    const global = Buffer.from(String(lines[ti + 1] || '').trim(), 'base64');
    if (global.length !== 64 || !crypto.verify(null, Buffer.concat([sig.subarray(10), Buffer.from(trusted, 'utf8')]), key, global)) {
      return { ok: false, reason: 'the signature’s comment was changed' };
    }
    return { ok: true, trusted };
  } catch (e) {
    return { ok: false, reason: `the signature could not be read (${e instanceof Error ? e.message : String(e)})` };
  }
}

/**
 * Signs `data` in minisign's "Ed" format (what scripts/update-key.mjs uses; `minisign -V` verifies it).
 * @param {Buffer | string} data @param {crypto.KeyObject} privateKey @param {Buffer} keyId @param {string} trusted
 */
function sign(data, privateKey, keyId, trusted) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  const s = crypto.sign(null, body, privateKey);
  const global = crypto.sign(null, Buffer.concat([s, Buffer.from(trusted, 'utf8')]), privateKey);
  return `untrusted comment: signature from Inkwright release key\n${Buffer.concat([Buffer.from('Ed', 'latin1'), keyId, s]).toString('base64')}\ntrusted comment: ${trusted}\n${global.toString('base64')}\n`;
}

/** A minisign public key file for a raw Ed25519 public key. @param {crypto.KeyObject} publicKey @param {Buffer} keyId */
function publicKeyText(publicKey, keyId) {
  const x = Buffer.from(/** @type {string} */ (publicKey.export({ format: 'jwk' }).x), 'base64url');
  return `untrusted comment: Inkwright release key ${keyId.toString('hex').toUpperCase()}\n${Buffer.concat([Buffer.from('Ed', 'latin1'), keyId, x]).toString('base64')}\n`;
}

/** Every sha512 value in a latest.yml (top-level and per file). @param {string} yml */
function hashes(yml) {
  return [...String(yml).matchAll(/^\s*(?:-\s*)?sha512:\s*['"]?([A-Za-z0-9+/=]+)['"]?\s*$/gm)].map(m => m[1]);
}

/**
 * Checks a downloaded update. `fetchText(name)` gets a file of the update's release ('' when missing).
 * @param {{ version: string, sha512?: string, files?: { sha512?: string }[] }} info electron-updater's UpdateInfo
 * @param {(name: string) => Promise<string>} fetchText @param {string} pubText
 * @returns {Promise<{ ok: true } | { ok: false, reason: string }>}
 */
async function checkUpdate(info, fetchText, pubText) {
  let yml, sig;
  try { [yml, sig] = await Promise.all([fetchText('latest.yml'), fetchText('latest.yml.minisig')]); } catch (e) {
    return { ok: false, reason: `the signature could not be downloaded (${e instanceof Error ? e.message : String(e)})` };
  }
  if (!sig) return { ok: false, reason: 'the release has no signature (latest.yml.minisig)' };
  const v = verify(yml, sig, pubText);
  if (!v.ok) return v;
  const signed = hashes(yml);
  const used = [info.sha512, ...(info.files || []).map(f => f.sha512)].filter(Boolean);
  if (!used.length || !used.every(h => signed.includes(/** @type {string} */ (h)))) return { ok: false, reason: 'the downloaded installer is not the one the signature covers' };
  if (!new RegExp(`^version:\\s*['"]?${info.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]?\\s*$`, 'm').test(yml)) return { ok: false, reason: 'the signed version doesn’t match the download' };
  return { ok: true };
}

module.exports = { verify, sign, publicKeyText, parsePublicKey, hashes, checkUpdate };
