import test from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, textToAdf } from '../src/core/adf.js';
import { parseDeviation, checkInvestigation } from '../src/core/deviation.js';
import { findSimilar, trends, tokenize, equipmentIds } from '../src/core/similarity.js';
import { sampleDeviations, DEVIATION_TEMPLATE } from '../src/core/samples.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const samples = sampleDeviations(NOW);
const byId = Object.fromEntries(samples.map((s) => [s.id, s]));
const asRecord = (s) => ({ key: s.id, summary: s.summary, text: s.text });

test('text -> ADF -> text keeps headings, fields and bullets', () => {
  const text = 'Occurred: 2026-11-01\nEquipment: TAB-02\n\n## Root cause\n- first\n- second';
  const back = adfToText(textToAdf(text));
  assert.match(back, /^Occurred: 2026-11-01\nEquipment: TAB-02/);
  assert.match(back, /## Root cause/);
  assert.match(back, /- first/);
  const parsed = parseDeviation(back);
  assert.equal(parsed.fields.equipment, 'TAB-02');
  assert.match(parsed.sections.rootCause, /first\nsecond/);
});

test('adfToText handles null, strings and unknown nodes', () => {
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('plain'), 'plain');
  assert.equal(adfToText({ type: 'doc', content: [{ type: 'mystery' }] }), '');
});

test('parseDeviation maps section aliases and header fields', () => {
  const p = parseDeviation(byId['fbd-1'].text);
  assert.equal(p.fields.equipment, 'FBD-01');
  assert.equal(p.fields.classification, 'Major');
  assert.ok(p.sections.event.includes('72 C'));
  assert.ok(p.sections.rootCause.startsWith('5 Whys'));
  assert.ok(p.sections.capa.startsWith('CAPA:'));
});

test('a complete investigation is ready for QA review', () => {
  const r = checkInvestigation({ text: byId['fbd-1'].text, resolved: true, now: NOW });
  assert.equal(r.status, 'Ready for QA review');
  assert.equal(r.findings.filter((f) => f.severity !== 'minor').length, 0);
  assert.ok(r.score >= 90, `score ${r.score}`);
});

test('an empty investigation flags the critical GMP gaps first', () => {
  const r = checkInvestigation({ text: byId['punch-3'].text, recurrenceCount: 2, now: NOW });
  const ids = r.findings.map((f) => f.id);
  for (const id of ['other-batches', 'root-cause', 'capa-recurrence', 'impact']) assert.ok(ids.includes(id), id);
  assert.equal(r.findings[0].severity, 'critical');
  assert.ok(r.score < 30);
  assert.match(r.findings.find((f) => f.id === 'other-batches').ref, /211\.192/);
});

test('"operator error" without an underlying cause is challenged', () => {
  const r = checkInvestigation({ text: byId['bal-1'].text, now: NOW });
  const ids = r.findings.map((f) => f.id);
  assert.ok(ids.includes('root-cause'), 'two-word root cause is too short');
  const longer = byId['punch-2'].text.replace('Human error: cleaning step skipped by operator.', 'Human error: the operator skipped the cleaning step at the end of the shift.');
  const r2 = checkInvestigation({ text: longer, resolved: true, now: NOW });
  assert.ok(r2.findings.some((f) => f.id === 'human-error'));
  const explained = longer.replace('the operator skipped', 'operator error because the checklist omits');
  const r3 = checkInvestigation({ text: explained, resolved: true, now: NOW });
  assert.ok(!r3.findings.some((f) => f.id === 'human-error'));
});

test('aging uses the occurrence date and the target', () => {
  const r = checkInvestigation({ text: byId['punch-3'].text.replace(/Occurred: .*/, 'Occurred: 2026-10-01'), now: NOW, targetDays: 30 });
  const overdue = r.findings.find((f) => f.id === 'overdue');
  assert.ok(overdue);
  assert.equal(r.ageDays, 61);
  const ok = checkInvestigation({ text: byId['punch-3'].text, now: NOW });
  assert.ok(!ok.findings.some((f) => f.id === 'overdue'));
});

test('a justified "no other batches" statement satisfies the extension check', () => {
  const r = checkInvestigation({ text: byId['clean-1'].text, resolved: true, now: NOW });
  assert.ok(!r.findings.some((f) => f.id === 'other-batches'));
  const bare = byId['clean-1'].text.replace(/## Affected batches\n.*\n/, '## Affected batches\nNone.\n');
  const r2 = checkInvestigation({ text: bare, resolved: true, now: NOW });
  assert.ok(r2.findings.some((f) => f.id === 'other-batches'));
});

test('linked CAPA issues count as a CAPA', () => {
  const r = checkInvestigation({ text: byId['bal-1'].text, linkedCapaKeys: ['QA-12'], now: NOW });
  assert.ok(!r.findings.some((f) => f.id === 'capa'));
});

test('recurrence: the third TAB-02 sticking event finds the two earlier ones first', () => {
  const corpus = samples.map(asRecord);
  const res = findSimilar(asRecord(byId['punch-3']), corpus);
  assert.deepEqual(res.matches.slice(0, 2).map((m) => m.key).sort(), ['punch-1', 'punch-2']);
  assert.equal(res.recurring, true);
  assert.ok(res.matches[0].sharedEquipment.includes('TAB-02'));
  assert.ok(res.matches.every((m) => m.key !== 'punch-3'));
});

test('recurrence: an unrelated deviation is not reported as recurring', () => {
  const res = findSimilar(asRecord(byId['em-1']), samples.map(asRecord));
  assert.equal(res.recurring, false);
});

test('trends flag an equipment cluster inside the window', () => {
  const t = trends(samples.map(asRecord), { now: NOW, clusterDays: 180, clusterSize: 3 });
  const sig = t.signals.find((s) => s.equipment === 'TAB-02');
  assert.ok(sig);
  assert.equal(sig.count, 3);
  assert.equal(t.total, samples.length);
  const tight = trends(samples.map(asRecord), { now: NOW, clusterDays: 30 });
  assert.equal(tight.signals.length, 0);
});

test('tokenize drops stop words and numbers', () => {
  assert.deepEqual(tokenize('The punch was sticking at 2026'), ['punch', 'stick']);
});

test('the blank template parses into every section', () => {
  const p = parseDeviation(DEVIATION_TEMPLATE);
  assert.equal(p.fields.occurred, 'YYYY-MM-DD');
  const r = checkInvestigation({ text: DEVIATION_TEMPLATE, now: NOW });
  assert.ok(r.findings.length >= 6);
});

test('"due to operator error" with no system factor is still challenged', () => {
  const base = byId['punch-2'].text;
  for (const rc of [
    'Root cause established as due to operator error during the shift change.',
    'The operator did not follow SOP-PRD-114 at the start of the campaign run.',
    'Operator mistake at set-up; action: retrained the operator on the press set-up.',
  ]) {
    const text = base.replace('Human error: cleaning step skipped by operator.', rc);
    const r = checkInvestigation({ text, resolved: true, now: NOW });
    assert.ok(r.findings.some((f) => f.id === 'human-error'), rc);
    assert.match(r.findings.find((f) => f.id === 'human-error').ref, /process, procedural or system based errors/);
  }
});

test('"none identified as yet" is not a justified scope statement', () => {
  const text = byId['clean-1'].text.replace(/## Affected batches\n.*\n/, '## Affected batches\nNone identified as yet.\n');
  const r = checkInvestigation({ text, resolved: true, now: NOW });
  assert.ok(r.findings.some((f) => f.id === 'other-batches'));
});

test('listing only the deviating batch, SOPs, CAPAs or work item keys does not satisfy the scope check', () => {
  const text = byId['clean-1'].text.replace(/## Affected batches\n.*\n/, '## Affected batches\nQRX-B2617 only. See SOP-1234, CAPA-1001 and QA-123.\n');
  const r = checkInvestigation({ text, resolved: true, now: NOW, projectKey: 'QA' });
  assert.ok(r.findings.some((f) => f.id === 'other-batches'));
});

test('aging is cited as site practice, not as a regulation', () => {
  const r = checkInvestigation({ text: byId['punch-3'].text.replace(/Occurred: .*/, 'Occurred: 2026-10-01'), now: NOW });
  assert.doesNotMatch(r.findings.find((f) => f.id === 'overdue').ref, /CFR/);
});

test('equipment IDs are extracted, not split into words', () => {
  assert.deepEqual(equipmentIds('Tablet press TAB-02, FBD-01'), ['TAB-02', 'FBD-01']);
  assert.deepEqual(equipmentIds('Warehouse rack'), ['WAREHOUSE RACK']);
  const t = trends(samples.map(asRecord), { now: NOW, clusterDays: 365 });
  assert.ok(!t.equipment.some((e) => e.equipment === 'PRESS'));
});

test('only earlier events count as recurrences', () => {
  const first = findSimilar(asRecord(byId['punch-1']), samples.map(asRecord));
  assert.equal(first.recurrenceCount, 0, 'the first event has no earlier occurrences');
  assert.ok(first.matches.some((m) => m.key === 'punch-3' && !m.earlier), 'later events are still listed');
});

test('months without deviations appear with zero', () => {
  const recs = [
    { key: 'A', summary: 'a', text: 'Occurred: 2026-01-10' },
    { key: 'B', summary: 'b', text: 'Occurred: 2026-04-02' },
  ];
  assert.deepEqual(trends(recs, { now: NOW }).months.map((m) => m.count), [1, 0, 0, 1]);
});
