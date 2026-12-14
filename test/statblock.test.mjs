// LitRPG stat blocks (HANDOFF Part 3 item 13, ADR 042). In the chapter file a stat block is a fenced block
// ```stat-status … ``` (Margin keeps it as a code block); each export target renders it its own way.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const sb = require('../electron/core/statblock.cjs');
const md = require('../electron/core/md.cjs');

const body = '[Status]\nName: Mara Vell\nLevel: 12 (+1)\nClass: Tide Warden\n---\nStrength: 14\nHP: 120/140';
const chapter = `# Ch 1\n\nShe blinked.\n\n\`\`\`stat-status\n${body}\n\`\`\`\n\nThe window faded.\n`;

test('parse: kind from the fence, a title in brackets, label/value rows and dividers', () => {
  const b = sb.parse(body, 'stat-status');
  assert.equal(b.kind, 'status');
  assert.equal(b.title, 'Status');
  assert.deepEqual(b.rows[0], { label: 'Name', value: 'Mara Vell' });
  assert.deepEqual(b.rows[3], { divider: true });
  assert.equal(b.rows.length, 6);
  assert.equal(sb.parse('Gained a level!', 'stat').kind, 'status', 'plain "stat" is a status window');
  assert.deepEqual(sb.parse('Gained a level!', 'stat-notice').rows, [{ text: 'Gained a level!' }]);
  assert.equal(sb.kindOf('stat-skill'), 'skill');
  assert.equal(sb.kindOf('js'), null, 'other code fences are not stat blocks');
});

test('EPUB and print: an <aside> with a table, escaped', () => {
  const html = md.toHTML(chapter);
  assert.match(html, /<aside class="stat-block stat-status" role="note" aria-label="Status"><table>/);
  assert.match(html, /<th scope="row">Level<\/th><td>12 \(\+1\)<\/td>/);
  assert.ok(!html.includes('```'));
  assert.ok(md.toHTML('```stat-item\n[<Sword>]\nDamage: 5 & more\n```').includes('&lt;Sword&gt;') && md.toHTML('```stat-item\nDamage: 5 & more\n```').includes('5 &amp; more'));
});

test('old System windows (box lines, plain ``` fences) stay monospaced blocks', () => {
  assert.match(md.toHTML('```\n│ HP 10 │\n```'), /<pre class="system">/);
  assert.match(md.toHTML('┌──┐\n│ HP │\n└──┘'), /<pre class="system">/);
});

test('Royal Road: a bordered table that survives pasting (inline styles only)', () => {
  const html = md.toHTML(chapter, { statBlocks: 'table' });
  assert.match(html, /<table style="[^"]*border:1px solid[^"]*">/);
  assert.ok(!/class=/.test(html.slice(html.indexOf('<table'), html.indexOf('</table>'))), 'no classes: the site strips them');
  assert.match(html, /<strong>Status<\/strong>/);
});

test('Patreon / Wattpad: no tables, bold labels on their own lines', () => {
  const html = md.toHTML(chapter, { statBlocks: 'plain' });
  assert.ok(!html.includes('<table'));
  assert.match(html, /<p><strong>Status<\/strong><\/p>/);
  assert.match(html, /<p><strong>Level:<\/strong> 12 \(\+1\)<\/p>/);
});

test('AO3: monospaced text block', () => {
  assert.match(md.toHTML(chapter, { statBlocks: 'pre' }), /<pre>\[Status\]\nName: Mara Vell/);
});

test('narrated (audiobook script): read-aloud sentences, dividers silent', () => {
  assert.equal(sb.narrate(sb.parse(body, 'stat-status')), 'Status window. Name: Mara Vell. Level: 12 (plus 1). Class: Tide Warden. Strength: 14. HP: 120 of 140.');
  const text = sb.narrateMarkdown(chapter);
  assert.ok(text.includes('She blinked.\n\nStatus window. Name: Mara Vell.'));
  assert.ok(!text.includes('```'));
});

test('publish: Royal Road copies a table, Patreon copies plain lines', () => {
  const publish = require('../electron/core/publish.cjs');
  const novel = { read: () => chapter, load: (_n, d) => d };
  assert.match(publish.format(novel, 'Chapters/01 Ch 1.md', 'royalroad').html, /<table style=/);
  const pat = publish.format(novel, 'Chapters/01 Ch 1.md', 'patreon');
  assert.ok(!pat.html.includes('<table') && pat.html.includes('<strong>Level:</strong>'));
});

test('template: a new block for each kind, parseable', () => {
  for (const k of sb.KINDS) {
    const t = sb.template(k);
    assert.match(t, new RegExp('^```stat-' + k + '\\n'));
    assert.equal(sb.parse(t.split('\n').slice(1, -1).join('\n'), 'stat-' + k).kind, k);
  }
});
