// Use cases shared by the Jira UI (resolver) and the Rovo actions / MCP tools.

import {
  getIssue, searchDeviations, addComment, createSampleIssues, searchProcedures, UserError,
} from './atlassian.js';
import { checkInvestigation, parseDeviation } from './core/deviation.js';
import { findSimilar, trends, tokenize } from './core/similarity.js';
import { sampleDeviations } from './core/samples.js';

const SOP_NUMBER = /\bSOP-[A-Z0-9-]{2,20}\b/g;
const DEFAULT_TARGET_DAYS = 30;

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export async function analyseIssue({ issueKey, siteUrl, targetDays }) {
  const target = await getIssue(issueKey, siteUrl);
  const corpus = target.projectKey ? await searchDeviations(target.projectKey, siteUrl) : [];
  const similar = findSimilar(target, corpus);
  const check = checkInvestigation({
    text: target.text,
    created: target.created,
    resolved: target.resolved,
    linkedCapaKeys: target.linkedCapaKeys,
    recurrenceCount: similar.recurrenceCount,
    targetDays: clampInt(targetDays, 1, 365, DEFAULT_TARGET_DAYS),
  });
  return {
    issue: { key: target.key, summary: target.summary, status: target.status, url: target.url },
    isDeviationRecord: Object.keys(parseDeviation(target.text).sections).length > 0,
    check,
    similar,
    corpusSize: corpus.length,
  };
}

export async function projectTrends({ projectKey, siteUrl, windowDays }) {
  const records = await searchDeviations(projectKey, siteUrl);
  const t = trends(records, { clusterDays: clampInt(windowDays, 7, 730, 90) });
  const open = records.filter((r) => !r.resolved).map((r) => {
    const c = checkInvestigation({ text: r.text, created: r.created, linkedCapaKeys: r.linkedCapaKeys });
    return { key: r.key, summary: r.summary, url: r.url, score: c.score, status: c.status, ageDays: c.ageDays };
  }).sort((a, b) => a.score - b.score);
  return { ...t, open };
}

export async function relatedProcedures({ issueKey, siteUrl }) {
  const target = await getIssue(issueKey, siteUrl);
  const { sections } = parseDeviation(target.text);
  const text = [target.summary, sections.event, sections.rootCause].filter(Boolean).join(' ');
  const sopNumbers = [...new Set(target.text.match(SOP_NUMBER) ?? [])].slice(0, 5);
  const counts = new Map();
  for (const t of tokenize(text)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const terms = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t);
  return { sopNumbers, terms, ...(await searchProcedures(terms, sopNumbers)) };
}

export function summaryText(analysis) {
  const { issue, check, similar } = analysis;
  const lines = [
    '## Deviation investigation check (GxP Deviation Investigator)',
    `Completeness ${check.score}/100. ${check.status}.`,
  ];
  if (check.findings.length) {
    lines.push('', '## Gaps');
    for (const f of check.findings) lines.push(`- [${f.severity.toUpperCase()}] ${f.title}. ${f.detail} (${f.ref})`);
  }
  if (similar.matches.length) {
    lines.push('', `## Similar deviations (${similar.recurrenceCount} in the last 12 months)`);
    for (const m of similar.matches) {
      const when = m.daysApart == null ? '' : `, ${m.daysApart} days apart`;
      lines.push(`- ${m.key}: ${m.summary} (similarity ${m.score}${when}). Root cause given: ${m.rootCause || 'none recorded'}`);
    }
  }
  lines.push('', 'Generated from the records in Jira. QA decides batch disposition and approves the investigation.');
  return { key: issue.key, text: lines.join('\n') };
}

export async function postSummary({ issueKey, siteUrl }) {
  const analysis = await analyseIssue({ issueKey, siteUrl });
  const { key, text } = summaryText(analysis);
  await addComment(key, text);
  return { posted: true, key, score: analysis.check.score };
}

export async function loadSamples({ projectKey }) {
  const created = await createSampleIssues(projectKey, sampleDeviations());
  return { created: created.length, keys: created.map((c) => c.key) };
}

export function errorMessage(err) {
  if (err instanceof UserError) return err.message;
  console.error(err);
  return 'Something went wrong while reading Jira. Try again, and check the app logs if it persists.';
}
