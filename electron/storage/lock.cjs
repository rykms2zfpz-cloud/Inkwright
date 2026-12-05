// "Who else has this novel open?" (HANDOFF Part 9.1; author's answer to Part 14 #3: Margin edits at the same time).
// Each app/computer writes its own .margin/locks/<device>.json with a heartbeat. Separate files mean no two apps
// (or synced computers) ever write the same lock file. A lock with a heartbeat older than STALE_MS is ignored, so a
// crashed app never blocks anyone. The lock only warns; it never stops the author from working.
const path = require('path');
const os = require('os');
const { z } = require('zod');
const { io } = require('./io.cjs');
const { atomicWrite, readText, codeOf } = require('./atomic.cjs');

const STALE_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;

const Lock = z.looseObject({ app: z.string(), device: z.string(), host: z.string(), pid: z.number(), started: z.string(), heartbeat: z.string() });
/** @typedef {z.infer<typeof Lock>} LockInfo */

/** @param {string} marginDir */
const lockDir = marginDir => path.join(marginDir, 'locks');

/**
 * Writes or refreshes this device's lock.
 * @param {string} marginDir @param {string} device @param {string} app @param {string} [started]
 */
function touch(marginDir, device, app, started = new Date().toISOString()) {
  /** @type {LockInfo} */
  const info = { app, device, host: os.hostname(), pid: process.pid, started, heartbeat: new Date().toISOString() };
  atomicWrite(path.join(lockDir(marginDir), `${device}.json`), JSON.stringify(info, null, 2));
  return info;
}

/**
 * Other apps/computers that have the novel open right now (fresh heartbeat), excluding this device.
 * @param {string} marginDir @param {string} device @param {number} [now]
 * @returns {LockInfo[]}
 */
function others(marginDir, device, now = Date.now()) {
  /** @type {string[]} */
  let files;
  try { files = /** @type {string[]} */ (io.readdirSync(lockDir(marginDir))); }
  catch (e) { if (codeOf(e) === 'ENOENT') return []; throw e; }
  /** @type {LockInfo[]} */
  const out = [];
  for (const f of files) {
    if (!f.endsWith('.json') || f === `${device}.json`) continue;
    /** @type {unknown} */
    let raw;
    try { raw = JSON.parse(readText(path.join(lockDir(marginDir), f)) || 'null'); } catch { continue; /* half-synced or damaged: ignore */ }
    const r = Lock.safeParse(raw);
    if (r.success && now - Date.parse(r.data.heartbeat) < STALE_MS) out.push(r.data);
  }
  return out;
}

/** Removes this device's lock (on close or quit). @param {string} marginDir @param {string} device */
function release(marginDir, device) {
  try { io.unlinkSync(path.join(lockDir(marginDir), `${device}.json`)); } catch { /* already gone */ }
}

/** "Margin on MacBook" — for the warning shown to the author. @param {LockInfo} l */
const describe = l => `${l.app} on ${l.host}`;

module.exports = { touch, others, release, describe, STALE_MS, HEARTBEAT_MS };
