// M11: crash reports stay on this PC, are redacted (paths, user names, keys, e-mails, manuscript text) and can be
// previewed exactly as they would be shared (HANDOFF Part 4 item 21, GDPR + §25 TDDDG).
import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crash from '../electron/core/crash.cjs';

const ctx = { home: 'C:\\Users\\oddname', user: 'oddname', novels: ['E:\\Writing\\The Salt Mage'] };

test('paths, the user name and novel folders are replaced', () => {
  const r = crash.redact('ENOENT: open C:\\Users\\oddname\\AppData\\Roaming\\Inkwright\\x.json at E:\\Writing\\The Salt Mage\\Chapters\\01 Arrival.md (oddname)', ctx);
  expect(r).not.toMatch(/oddname|Salt Mage|Arrival/);
  expect(r).toContain('<home>\\AppData\\Roaming\\Inkwright\\x.json');
  expect(r).toContain('<novel>\\Chapters\\<file>.md');
  expect(crash.redact('at /home/oddname/inkwright/main.cjs:12', { home: '/home/oddname', user: 'oddname' })).toBe('at <home>/inkwright/main.cjs:12');
  expect(crash.redact('C:/Users/oddname/x', ctx)).toBe('<home>/x');   // forward slashes too
  expect(crash.redact('c:\\users\\ODDNAME\\x', ctx)).toBe('<home>\\x');   // any case
});

test('keys, tokens and e-mail addresses are removed', () => {
  const r = crash.redact('auth sk-ant-api03-AbCdEf123456789_xyz and hf_abcdefghijklmnopqrstuvwxyz12 mail me@example.com Bearer eyJhbGciOiJIUzI1NiJ9.abc.def', ctx);
  expect(r).not.toMatch(/sk-ant-api03|hf_abc|me@example|eyJhbG/);
  expect(r).toContain('<key>');
  expect(r).toContain('<e-mail>');
});

test('manuscript text is removed: quoted text and long runs of prose', () => {
  const r = crash.redact('Unexpected token in "The lantern swung over the quiet harbour while Mara counted boats" at line 3', ctx);
  expect(r).not.toContain('lantern');
  expect(r).toContain('"<text>"');
  const prose = 'Error: could not parse The lantern swung over the quiet harbour while Mara counted boats and the gulls cried above the grey water';
  expect(crash.redact(prose, ctx)).not.toContain('gulls');
  // code-like stack lines stay readable
  expect(crash.redact('    at Novel.load (C:\\Users\\oddname\\app\\electron\\core\\novel.cjs:114:7)', ctx)).toBe('    at Novel.load (<home>\\app\\electron\\core\\novel.cjs:114:7)');
  expect(crash.redact("TypeError: Cannot read properties of undefined (reading 'title')", ctx)).toBe("TypeError: Cannot read properties of undefined (reading 'title')");
});

test('a report has only what it needs, everything redacted and shortened', () => {
  const err = new Error('boom at C:\\Users\\oddname\\x');
  const r = crash.build({ kind: 'main', error: err, version: '0.11.0', electron: '41.0.0', platform: 'win32', osRelease: '10.0.26300', ctx, now: new Date('2026-12-06T20:00:00Z') });
  expect(Object.keys(r).sort()).toEqual(['at', 'electron', 'id', 'kind', 'message', 'os', 'stack', 'version']);
  expect(r.message).toBe('boom at <home>\\x');
  expect(r.stack.split('\n').length).toBeLessThanOrEqual(25);
  expect(JSON.stringify(r)).not.toContain('oddname');
  expect(r.at).toBe('2026-12-06T20:00:00.000Z');
  const long = crash.build({ kind: 'renderer', error: { message: 'x'.repeat(5000) }, version: '1', ctx });
  expect(long.message.length).toBeLessThanOrEqual(500);
});

test('reports are saved on this PC, newest first, at most 20, and can be deleted', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-crash-'));
  try {
    for (let i = 0; i < 23; i++) crash.save(dir, crash.build({ kind: 'main', error: new Error(`e${i}`), version: '1', ctx, now: new Date(Date.UTC(2026, 11, 6, 10, 0, i)) }));
    const list = crash.list(dir);
    expect(list).toHaveLength(20);
    expect(list[0].message).toBe('e22');
    expect(crash.list(path.join(dir, 'missing'))).toEqual([]);
    fs.writeFileSync(path.join(dir, 'broken.json'), '{');   // a broken file is skipped, not fatal
    expect(crash.list(dir)).toHaveLength(20);
    crash.clear(dir);
    expect(crash.list(dir)).toEqual([]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the same crash in a loop is saved once a minute, not hundreds of times', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-crash-'));
  try {
    const at = s => crash.build({ kind: 'renderer', error: new Error('same'), version: '1', ctx, now: new Date(Date.UTC(2026, 11, 6, 10, 0, s)) });
    expect(crash.save(dir, at(0))).toBe(true);
    expect(crash.save(dir, at(30))).toBe(false);
    expect(crash.save(dir, at(61))).toBe(true);
    expect(crash.list(dir)).toHaveLength(2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the text to share is the redacted report, readable', () => {
  const r = crash.build({ kind: 'main', error: new Error('boom'), version: '0.11.0', ctx, now: new Date('2026-12-06T20:00:00Z') });
  const t = crash.shareText(r);
  expect(t).toContain('Inkwright 0.11.0');
  expect(t).toContain('boom');
  expect(t).toContain('2026-12-06');
});

test('the error type is kept in front of the message', () => {
  expect(crash.build({ kind: 'window', error: new TypeError('x is undefined'), version: '1', ctx }).message).toBe('TypeError: x is undefined');
  expect(crash.build({ kind: 'window', error: { name: 'RangeError', message: 'bad' }, version: '1', ctx }).message).toBe('RangeError: bad');
  expect(crash.build({ kind: 'main', error: new Error('plain'), version: '1', ctx }).message).toBe('plain');
});
