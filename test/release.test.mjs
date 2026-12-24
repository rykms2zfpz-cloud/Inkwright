// M10 publishing v2 (HANDOFF Part 3 item 14): release planner with Patreon tier offsets and buffer health, the Stub
// Planner for KDP Select (Kindle+) exclusivity, analytics CSV import against the release log, and the compliance
// helper's rules file (HANDOFF Part 4 item 12).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const release = require('../electron/core/release.cjs');

const planned = n => Array.from({ length: n }, (_, i) => ({ path: `Chapters/${String(i + 10).padStart(3, '0')}.md`, name: `Chapter ${i + 10}`, date: `2027-01-${String(i * 2 + 1).padStart(2, '0')}` }));

test('Patreon tiers get chapters ahead: a tier 5 ahead gets each public date\'s chapter + 5', () => {
  const r = release.tiers(planned(12), [{ name: 'Tier 1', ahead: 5 }, { name: 'Tier 2', ahead: 10 }]);
  assert.equal(r[0].name, 'Tier 1');
  // on the first public date (chapter 10 goes public) Tier 1 gets chapter 15
  assert.deepEqual(r[0].schedule[0], { date: '2027-01-01', name: 'Chapter 15', path: 'Chapters/015.md' });
  // chapters 10..14 are already due on Patreon now (they are within 5 of the public front)
  assert.deepEqual(r[0].dueNow.map(c => c.name), ['Chapter 10', 'Chapter 11', 'Chapter 12', 'Chapter 13', 'Chapter 14']);
  assert.equal(r[1].schedule.length, 2);   // only chapters 20 and 21 exist beyond 10 ahead
});

test('buffer health: ok with 2+ weeks to spare beyond the highest tier, low under 2 weeks, broken when a tier promise cannot be kept', () => {
  const tiers = [{ name: 'Tier 1', ahead: 5 }, { name: 'Tier 2', ahead: 10 }];
  assert.equal(release.health({ buffer: 20, perWeek: 3 }, tiers).level, 'ok');            // 10 spare = 3.3 weeks
  const low = release.health({ buffer: 14, perWeek: 3 }, tiers);
  assert.equal(low.level, 'low'); assert.match(low.message, /4 chapters? to spare/);
  const broken = release.health({ buffer: 7, perWeek: 3 }, tiers);
  assert.equal(broken.level, 'broken'); assert.match(broken.message, /Tier 2.*10 chapters ahead.*only 7/);
  assert.equal(release.health({ buffer: 0, perWeek: 3 }, []).level, 'broken');            // nothing left to post
  assert.equal(release.health({ buffer: 4, perWeek: 3 }, []).level, 'low');
});

// S11 (ADR 141)
test('notices to paste: what patrons really have, never more than is written', () => {
  const n = (buffer, tiers) => release.notices({ planned: planned(buffer), title: 'Tide' }, tiers);
  const two = n(12, [{ name: 'Mate', ahead: 5 }, { name: 'Captain', ahead: 10 }]);
  assert.equal(two.readers, 'Thank you for reading Tide! Patrons are up to 10 chapters ahead of the public release: Mate 5, Captain 10.');
  assert.deepEqual(two.patrons, [
    { name: 'Mate', date: '2027-01-01', text: '“Chapter 15” is up for Mate. You are 5 chapters ahead of the public release. Thank you for your support!' },
    { name: 'Captain', date: '2027-01-01', text: '“Chapter 20” is up for Captain. You are 10 chapters ahead of the public release. Thank you for your support!' }]);
  const one = n(3, [{ name: 'Mate', ahead: 5 }]);
  assert.equal(one.readers, 'Thank you for reading Tide! Patrons are 3 chapters ahead of the public release.');
  assert.deepEqual(one.patrons, [], 'nothing new to announce');
  assert.match(n(1, [{ name: 'Mate', ahead: 1 }]).readers, / 1 chapter ahead /);
  assert.deepEqual([n(4, []), n(0, [{ name: 'Mate', ahead: 5 }]), n(4, [{ name: 'Free', ahead: 0 }])].map(x => [x.readers, x.patrons.length]), [['', 0], ['', 0], ['', 0]]);
});

test('the number in front of a file name stays out of the notice, a title that is a number stays', () => {
  const say = name => release.notices({ planned: [planned(1)[0], { ...planned(1)[0], name }], title: 'T' }, [{ name: 'A', ahead: 1 }]).patrons[0].text.match(/“(.*?)”/)[1];
  assert.deepEqual(['02 The Ledger', '003 - Low Tide', '12', '7 Days'].map(say), ['The Ledger', 'Low Tide', '12', '7 Days']);
});

test('more than two chapters a day gets a hint that says where the advice comes from', () => {
  assert.deepEqual([release.pace(1), release.pace(2)], ['', '']);
  assert.match(release.pace(3), /3 chapters a day.*two.*not checked/s);
});

test('Stub Planner keeps the first chapters up to the sample share and unpublishes the rest, with a notice and 90-day reminders', () => {
  const chapters = Array.from({ length: 20 }, (_, i) => ({ path: `Chapters/${i + 1}.md`, name: `Chapter ${i + 1}`, words: 3000 }));
  const p = release.stubPlan(chapters, { samplePct: 10, enrolled: '2027-03-01', title: 'The Keeper\'s Light', link: 'https://amazon.com/dp/X' });
  assert.deepEqual(p.keep.map(c => c.name), ['Chapter 1', 'Chapter 2']);
  assert.equal(p.unpublish.length, 18);
  assert.ok(p.keptPct <= 10);
  assert.match(p.notice, /The Keeper's Light/); assert.match(p.notice, /https:\/\/amazon\.com\/dp\/X/);
  assert.deepEqual(p.terms.slice(0, 2).map(t => [t.start, t.end, t.remind]), [['2027-03-01', '2027-05-30', '2027-05-23'], ['2027-05-30', '2027-08-28', '2027-08-21']]);
  assert.match(p.warning, /KDP/);                                                          // the allowance is not confirmed by KDP's help
  assert.deepEqual(release.stubPlan(chapters, { samplePct: 0 }).keep, []);
});

test('analytics CSV import: dates and a views column are found, and release days are compared with other days', () => {
  const csv = 'Date,Views,Followers\n2027-01-01,500,3\n2027-01-02,100,1\n"2027-01-03","520","2"\n2027-01-04,120,0\n';
  const a = release.importStats(csv, [{ date: '2027-01-01T18:00:00Z' }, { date: '2027-01-03T18:00:00Z' }]);
  assert.equal(a.column, 'Views');
  assert.equal(a.days.length, 4);
  assert.equal(a.releaseAvg, 510); assert.equal(a.otherAvg, 110);
  assert.match(a.message, /release days/i);
  assert.throws(() => release.importStats('a;b\n', []), /date/i);
});

test('the compliance rules come from a data file with a checked date and a link to verify each platform', () => {
  const r = release.rules();
  assert.match(r.checked, /^\d{4}-\d{2}-\d{2}$/);
  for (const p of ['royalroad', 'scribblehub', 'kdp', 'ao3']) { assert.ok(r.platforms[p].rules.length > 0, p); assert.match(r.platforms[p].verify, /^https:\/\//); }
});

test('compliance: the share of explicit chapters and words, and warnings per platform', () => {
  const chapters = [{ path: 'a', words: 1000 }, { path: 'b', words: 3000 }, { path: 'c', words: 1000 }];
  const c = release.compliance({ chapters, explicit: { b: 'sexual' }, aiShare: 0.6 });
  assert.equal(c.explicitChapters, 1); assert.equal(c.explicitWordShare, 0.6);
  assert.ok(c.notes.some(n => n.platform === 'Royal Road' && /core of the story/.test(n.text)));
  assert.ok(c.notes.some(n => n.platform === 'Scribble Hub' && n.level === 'warn'));
  assert.ok(c.notes.some(n => n.platform === 'KDP' && /pornograph/i.test(n.text)));
  const clean = release.compliance({ chapters, explicit: {}, aiShare: 0 });
  assert.equal(clean.explicitChapters, 0);
  assert.ok(!clean.notes.some(n => n.level === 'warn'));
});
