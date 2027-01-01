// M10 "done when" (HANDOFF Part 7.2, acceptance scenario 14): an overnight run survives a forced restart. The app is
// killed hard in the middle of chapter 2; started again with the same profile, it opens the novel by itself and
// resumes at the last finished beat: the plan is not asked for again, no finished beat is written twice, and both
// chapters end up staged for review. The fake Ollama lives in the test process, so it outlives the app.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import { execFileSync } from 'child_process';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const PLAN = n => ({ title: `Night ${n}`, scenes: [
  { summary: `First scene of night ${n}.`, pov: 'Mara', place: 'lamp room', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara Venn'], mature: 'none', words: 1400, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }] },
  { summary: `Second scene of night ${n}.`, pov: 'Mara', place: 'cliff', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara Venn'], mature: 'none', words: 1400, beats: [{ goal: 'three', words: 700 }, { goal: 'four', words: 700 }] },
] });

// Kill the app like a power cut: the whole process tree, at once. On Windows a plain kill only ends the main
// process; its helpers keep the single-instance lock, so the next start would quit straight away.
async function hardKill(proc, userData) {
  const exited = new Promise(r => (proc.exitCode !== null ? r() : proc.once('exit', r)));
  // taskkill also fails when a child ends by itself meanwhile; that the app is gone is checked by `exited`
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* see above */ } }
  else proc.kill('SIGKILL');
  await exited;
  await new Promise(r => setTimeout(r, 1500));
  // Windows gives the lock on the profile back a moment after the process is gone; an app that starts before that closes again at once
  const lock = path.join(userData, 'lockfile');
  await expect.poll(() => { try { fs.closeSync(fs.openSync(lock, 'r+')); return 'free'; } catch (e) { return e.code === 'ENOENT' ? 'free' : 'held'; } }, { timeout: 15000 }).toBe('free');
}

// The plan adds up to the default chapter length (2,800 words), so its beats are not scaled, and each fake beat is long
// enough (about 500 words) that the writer is not asked to carry on (ADR 037).
test('an overnight run survives a forced restart and resumes at the last finished beat', async () => {
  test.setTimeout(120000);
  const ollama = await fakeOllama({ plan: PLAN, beat: n => `Beat number ${n} of the night. ${'The lamp burned on over the water. '.repeat(70)}`.trim(), beatMs: 1500 });
  const novel = tempNovel();
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\n\n## Mara Venn\nAge: 30. Keeper of the light.\n');
  const settings = { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' };
  const first = await launch({ novel, width: 1500, height: 1000, settings });
  const stateFile = path.join(novel, '.margin', 'inkwright', 'overnight.json');
  try {
    const page = first.page;
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const box = page.locator('[data-tour="overnight"]');
    await box.getByText('Write several chapters (overnight)', { exact: true }).click();
    await box.getByLabel('Chapters to draft overnight').fill('2');
    await box.getByRole('button', { name: 'Start overnight run' }).click();
    // chapter 1 has 4 beats; wait until chapter 2 has 1 finished beat (beat 6 is being written), then kill the app hard
    await expect.poll(() => ollama.calls.generate.length, { timeout: 30000 }).toBeGreaterThanOrEqual(6);
  } finally { await hardKill(first.app.process(), first.userData); }
  const mid = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  expect(mid.status).toBe('running');
  expect(mid.done).toHaveLength(1);
  const plans = ollama.calls.chat.length;
  expect(plans).toBe(2);
  const beatsBefore = ollama.calls.generate.length;

  // start again with the same profile: the app opens the novel and carries on by itself
  const second = await launch({ userData: first.userData, width: 1500, height: 1000 });
  try {
    await expect(second.page.locator('.toast')).toContainText('Continuing the overnight run', { timeout: 20000 });
    await expect.poll(() => JSON.parse(fs.readFileSync(stateFile, 'utf8')).status, { timeout: 30000 }).toBe('done');
    expect(ollama.calls.chat.length).toBe(plans);                       // chapter 2's plan came from the checkpoint
    const redone = ollama.calls.generate.length - beatsBefore;
    expect(redone).toBeLessThanOrEqual(3);                               // at most the beat that was cut off, plus the rest
    const run = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    expect(run.done.map(d => d.title)).toEqual(['Night 1', 'Night 2']);
    const draft = JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'staging', `${run.done[1].draftId}.json`), 'utf8'));
    const texts = draft.scenes.flatMap(s => s.beats).map(b => b.text);
    expect(texts).toHaveLength(4);
    expect(new Set(texts).size).toBe(4);                                 // no beat twice
    // nothing went into the book by itself
    expect(fs.readdirSync(path.join(novel, 'Chapters'))).toHaveLength(3);
    const s = JSON.parse(fs.readFileSync(path.join(second.userData, 'settings.json'), 'utf8'));
    expect(s.overnightNovel).toBe('');
  } finally { await second.app.close(); await ollama.close(); }
});

// Step 1.3 (ADR 065): Claude plans, the local model writes, and Claude is at its usage limit.
test('at Claude’s usage limit the run waits, still waits after a restart, and can go on with the local director', async () => {
  test.skip(process.platform !== 'win32', 'the fake Claude is a .cmd file');
  test.setTimeout(120000);
  const ollama = await fakeOllama({ plan: PLAN, beat: n => `Beat number ${n} of the night. ${'The lamp burned on over the water. '.repeat(70)}`.trim() });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-claude-'));
  const exe = path.join(dir, 'claude.cmd');
  fs.writeFileSync(exe, `@echo off\r\nset "FAKE_CLAUDE_DIR=${dir}"\r\n"${process.execPath}" "${path.resolve('test/fixtures/fake-claude.cjs')}" %*\r\n`);
  const asked = () => (fs.existsSync(path.join(dir, 'calls.txt')) ? fs.statSync(path.join(dir, 'calls.txt')).size : 0);
  const novel = tempNovel();
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\n\n## Mara Venn\nAge: 30. Keeper of the light.\n');
  const run = () => JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'overnight.json'), 'utf8'));
  const first = await launch({ novel, width: 1500, height: 1000, settings: { backend: 'claude', claudePath: exe, writeWith: 'local', director: 'claude', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await first.page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const box = first.page.locator('[data-tour="overnight"]');
    await box.getByText('Write several chapters (overnight)', { exact: true }).click();
    await expect(box.getByLabel('If Claude’s usage limit is reached')).toHaveValue('wait');
    await box.getByLabel('Chapters to draft overnight').fill('1');
    await box.getByRole('button', { name: 'Start overnight run' }).click();
    const dock = first.page.locator('.job-dock');
    await expect(dock.locator('header .stage')).toContainText('Waiting for Claude until', { timeout: 30000 });
    await expect(dock.getByRole('button', { name: 'Continue with the local director' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await first.page.screenshot({ path: test.info().outputPath('waiting.png') });
    expect(run().status).toBe('waiting');
    expect(run().failures).toBe(0);
    expect(asked()).toBe(1);
  } finally { await hardKill(first.app.process(), first.userData); }

  const second = await launch({ userData: first.userData, width: 1500, height: 1000 });
  try {
    const dock = second.page.locator('.job-dock');
    await expect(dock.locator('header .stage')).toContainText('Waiting for Claude until', { timeout: 30000 });
    expect(asked()).toBe(2);
    await dock.getByRole('button', { name: 'Continue with the local director' }).click();
    await expect.poll(() => run().status, { timeout: 30000 }).toBe('done');
    expect(run().done.map(d => d.title)).toEqual(['Night 1']);
    expect(asked()).toBe(2);                                  // the rest of the run did not ask Claude
    expect(ollama.calls.chat.length).toBe(1);
  } finally { await second.app.close(); await ollama.close(); }
});

test('a novel can’t be left while a task works on it, and closing the window only pauses the run', async () => {
  const ollama = await fakeOllama({ plan: PLAN, beat: n => `Beat number ${n} of the night. ${'The lamp burned on over the water. '.repeat(70)}`.trim(), beatMs: 1500 });
  const novel = tempNovel(), stateFile = path.join(novel, '.margin', 'inkwright', 'overnight.json');
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\n\n## Mara Venn\nAge: 30. Keeper of the light.\n');
  const { app, page, userData } = await launch({ novel, width: 1500, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  const proc = app.process();
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const box = page.locator('[data-tour="overnight"]');
    await box.getByText('Write several chapters (overnight)', { exact: true }).click();
    await box.getByLabel('Chapters to draft overnight').fill('2');
    await box.getByRole('button', { name: 'Start overnight run' }).click();
    await expect.poll(() => ollama.calls.generate.length, { timeout: 30000 }).toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: 'Close novel' }).click();
    await expect(page.locator('.toast')).toContainText('still working on this novel');
    await expect(box).toBeVisible();
    const gone = new Promise(r => proc.once('exit', r));
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
    await gone;
  } finally { proc.kill(); }
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).status).toBe('running');
  expect(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).overnightNovel).toBe(novel);
});
