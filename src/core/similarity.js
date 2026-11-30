// Recurrence detection: TF-IDF cosine similarity over deviation text, boosted when records share
// equipment or product. Pure functions over plain records.

import { parseDeviation, parseDate } from './deviation.js';

const STOP = new Set(
  ('a an and are as at be been but by for from had has have in into is it its of on or that the this to was were ' +
    'which with during after before not no all any per than then there their our we they he she his her one two ' +
    'found noted observed batch deviation occurred product equipment classification minor major critical').split(' '),
);

export function tokenize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length > 2 && !STOP.has(t) && !/^\d+$/.test(t))
    .map(stem);
}

// Light suffix stripping so "sticking"/"sticks"/"stuck" variants partly align. Deliberately simple.
function stem(t) {
  return t.replace(/(ings|ing|ed|es|s)$/, '') || t;
}

/**
 * @typedef {{ key: string, summary: string, text: string, created?: string, url?: string, status?: string }} DeviationRecord
 */

// "Tablet press TAB-02, FBD-01" -> ["TAB-02", "FBD-01"]; free text without IDs is kept whole.
export function equipmentIds(value) {
  const v = String(value ?? '').toUpperCase();
  const ids = v.match(/\b[A-Z]{2,6}-?\d{1,4}[A-Z]?\b/g);
  if (ids) return [...new Set(ids)];
  return v.split(/[,;]+/).map((e) => e.trim()).filter(Boolean);
}

export function profile(record) {
  const { fields, sections } = parseDeviation(record.text);
  const body = [record.summary, sections.event, sections.rootCause, sections.impact].filter(Boolean).join(' ');
  return {
    key: record.key,
    summary: record.summary,
    url: record.url,
    status: record.status,
    equipment: equipmentIds(fields.equipment),
    product: (fields.product || '').toUpperCase(),
    occurred: parseDate(fields.occurred) ?? (record.created ? new Date(record.created) : null),
    rootCause: sections.rootCause ?? '',
    tokens: tokenize(body),
  };
}

function vectors(profiles) {
  const df = new Map();
  for (const p of profiles) for (const t of new Set(p.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = profiles.length;
  return profiles.map((p) => {
    const tf = new Map();
    for (const t of p.tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    const v = new Map();
    let norm = 0;
    for (const [t, c] of tf) {
      const w = (1 + Math.log(c)) * Math.log(1 + n / (df.get(t) ?? 1));
      v.set(t, w);
      norm += w * w;
    }
    return { v, norm: Math.sqrt(norm) };
  });
}

function cosine(a, b) {
  if (!a.norm || !b.norm) return 0;
  let dot = 0;
  const [small, large] = a.v.size < b.v.size ? [a.v, b.v] : [b.v, a.v];
  for (const [t, w] of small) {
    const o = large.get(t);
    if (o) dot += w * o;
  }
  return dot / (a.norm * b.norm);
}

/**
 * Rank the corpus by similarity to the target. Returns matches with score >= threshold.
 * @param {DeviationRecord} target
 * @param {DeviationRecord[]} corpus other deviations (target may be included; it is skipped)
 * @param {{ threshold?: number, windowDays?: number, limit?: number }} [opts]
 */
export function findSimilar(target, corpus, opts = {}) {
  const { threshold = 0.3, windowDays = 365, limit = 5 } = opts;
  const all = [target, ...corpus.filter((r) => r.key !== target.key)].map(profile);
  const vecs = vectors(all);
  const t = all[0];
  const matches = [];
  for (let i = 1; i < all.length; i++) {
    const p = all[i];
    let score = cosine(vecs[0], vecs[i]);
    const sharedEquipment = p.equipment.filter((e) => t.equipment.includes(e));
    if (sharedEquipment.length) score += 0.15;
    if (t.product && p.product === t.product) score += 0.05;
    score = Math.min(1, score);
    if (score < threshold) continue;
    const daysApart = t.occurred && p.occurred
      ? Math.round(Math.abs(t.occurred - p.occurred) / 86_400_000)
      : null;
    // "Has this happened before?": only earlier events with a known date count as recurrences.
    const earlier = Boolean(t.occurred && p.occurred && p.occurred < t.occurred);
    matches.push({
      key: p.key,
      summary: p.summary,
      url: p.url,
      status: p.status,
      score: Math.round(score * 100) / 100,
      sharedEquipment,
      daysApart,
      earlier,
      inWindow: earlier && daysApart <= windowDays,
      rootCause: p.rootCause.split('\n')[0].slice(0, 200),
      sharedTerms: topShared(vecs[0], vecs[i]),
    });
  }
  matches.sort((a, b) => b.score - a.score);
  const recurrenceCount = matches.filter((m) => m.inWindow).length;
  return { recurrenceCount, recurring: recurrenceCount >= 2, matches: matches.slice(0, limit) };
}

function topShared(a, b, n = 4) {
  const shared = [];
  for (const [t, w] of a.v) if (b.v.has(t)) shared.push([t, w * b.v.get(t)]);
  return shared.sort((x, y) => y[1] - x[1]).slice(0, n).map(([t]) => t);
}

/**
 * Trend deviations by equipment and month, flagging clusters.
 * @param {DeviationRecord[]} records
 * @param {{ now?: Date, clusterDays?: number, clusterSize?: number }} [opts]
 */
export function trends(records, opts = {}) {
  const { now = new Date(), clusterDays = 90, clusterSize = 3 } = opts;
  const ps = records.map(profile);
  const byEquipment = new Map();
  const byMonth = new Map();
  for (const p of ps) {
    for (const e of p.equipment.length ? p.equipment : ['(none)']) {
      if (!byEquipment.has(e)) byEquipment.set(e, []);
      byEquipment.get(e).push(p);
    }
    if (p.occurred) {
      const m = p.occurred.toISOString().slice(0, 7);
      byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
    }
  }
  const signals = [];
  const equipment = [];
  for (const [e, list] of byEquipment) {
    const recent = list.filter((p) => p.occurred && now - p.occurred <= clusterDays * 86_400_000);
    equipment.push({ equipment: e, total: list.length, recent: recent.length, keys: list.map((p) => p.key) });
    if (e !== '(none)' && recent.length >= clusterSize) {
      signals.push({
        type: 'equipment-cluster',
        equipment: e,
        count: recent.length,
        keys: recent.map((p) => p.key),
        message: `${recent.length} deviations on ${e} in the last ${clusterDays} days`,
      });
    }
  }
  equipment.sort((a, b) => b.total - a.total);
  const months = fillMonths(byMonth);
  return { total: records.length, equipment, months, signals };
}

// Every month from the first to the last occurrence, including months with no deviations.
function fillMonths(byMonth) {
  const keys = [...byMonth.keys()].sort();
  if (!keys.length) return [];
  const out = [];
  let [y, m] = keys[0].split('-').map(Number);
  const [ly, lm] = keys.at(-1).split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push({ month: key, count: byMonth.get(key) ?? 0 });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}
