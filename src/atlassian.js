// Thin wrappers over the Jira and Confluence REST APIs. Reads run as the calling user, so the app
// never shows a user anything they could not already see in Jira or Confluence.

import api, { route } from '@forge/api';
import { adfToText, textToAdf } from './core/adf.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,9}-\d{1,9}$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,9}$/;
export const DEVIATION_LABEL = 'deviation';
const FIELDS = 'summary,description,created,resolutiondate,status,project,issuelinks,labels';
const MAX_CORPUS = 500;

export function assertIssueKey(key) {
  const k = String(key ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(k)) throw new UserError(`"${key}" is not a Jira work item key such as QA-12.`);
  return k;
}

export function assertProjectKey(key) {
  const k = String(key ?? '').trim().toUpperCase();
  if (!PROJECT_KEY.test(k)) throw new UserError(`"${key}" is not a Jira project key such as QA.`);
  return k;
}

export class UserError extends Error {}

async function jira(path, options) {
  const res = await api.asUser().requestJira(path, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
  });
  if (res.status === 404) throw new UserError('Not found, or you do not have permission to see it.');
  if (!res.ok) throw new Error(`Jira API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

function toRecord(issue, siteUrl) {
  const f = issue.fields ?? {};
  return {
    key: issue.key,
    summary: f.summary ?? '',
    text: adfToText(f.description),
    created: f.created,
    resolved: Boolean(f.resolutiondate),
    status: f.status?.name,
    projectKey: f.project?.key,
    url: siteUrl ? `${siteUrl}/browse/${issue.key}` : undefined,
    linkedCapaKeys: (f.issuelinks ?? [])
      .map((l) => l.outwardIssue ?? l.inwardIssue)
      .filter((i) => i && (/capa/i.test(i.fields?.issuetype?.name ?? '') || /^\s*capa\b/i.test(i.fields?.summary ?? '')))
      .map((i) => i.key),
  };
}

export async function getIssue(key, siteUrl) {
  const issue = await jira(route`/rest/api/3/issue/${assertIssueKey(key)}?fields=${FIELDS}`);
  return toRecord(issue, siteUrl);
}

export async function searchDeviations(projectKey, siteUrl) {
  const jql = `project = "${assertProjectKey(projectKey)}" AND labels = "${DEVIATION_LABEL}" ORDER BY created DESC`;
  const out = [];
  let nextPageToken;
  do {
    const page = await jira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: JSON.stringify({ jql, fields: FIELDS.split(','), maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    for (const issue of page.issues ?? []) out.push(toRecord(issue, siteUrl));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && out.length < MAX_CORPUS);
  return out;
}

export async function addComment(key, text) {
  return jira(route`/rest/api/3/issue/${assertIssueKey(key)}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body: textToAdf(text) }),
  });
}

async function issueTypeFor(projectKey) {
  const meta = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?maxResults=50`);
  const types = (meta.issueTypes ?? meta.values ?? []).filter((t) => !t.subtask);
  const preferred = types.find((t) => /deviation/i.test(t.name)) ?? types.find((t) => t.name === 'Task') ?? types[0];
  if (!preferred) throw new UserError(`You cannot create work items in project ${projectKey}.`);
  return preferred.id;
}

async function moveToDone(key) {
  const { transitions = [] } = await jira(route`/rest/api/3/issue/${key}/transitions`);
  const done = transitions.find((t) => t.to?.statusCategory?.key === 'done');
  if (done) {
    await jira(route`/rest/api/3/issue/${key}/transitions`, {
      method: 'POST',
      body: JSON.stringify({ transition: { id: done.id } }),
    });
  }
  return Boolean(done);
}

export async function createSampleIssues(projectKey, samples) {
  const pk = assertProjectKey(projectKey);
  const typeId = await issueTypeFor(pk);
  const created = [];
  for (const s of samples) {
    const res = await jira(route`/rest/api/3/issue`, {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          project: { key: pk },
          issuetype: { id: typeId },
          summary: s.summary,
          description: textToAdf(s.text),
          labels: [DEVIATION_LABEL, 'gxp-sample-data'],
        },
      }),
    });
    const closed = s.done ? await moveToDone(res.key) : false;
    created.push({ key: res.key, closed });
  }
  return created;
}

// Confluence is optional: if the app is not connected to Confluence, return an explanation instead.
export async function searchProcedures(terms, sopNumbers) {
  const clauses = [
    ...sopNumbers.map((n) => `title ~ "${cqlEscape(n)}"`),
    ...(terms.length ? [`text ~ "${cqlEscape(terms.join(' '))}"`] : []),
  ];
  if (!clauses.length) return { available: true, results: [] };
  const cql = `type = page AND (${clauses.join(' OR ')})`;
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=10`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404 || res.status === 403) {
    return { available: false, results: [], note: 'Confluence is not connected to this app, or you cannot search it.' };
  }
  if (!res.ok) throw new Error(`Confluence API ${res.status}`);
  const body = await res.json();
  const base = body._links?.base ?? '';
  return {
    available: true,
    results: (body.results ?? []).map((r) => ({
      title: r.content?.title ?? r.title,
      url: base && r.url ? `${base}${r.url}` : r.url,
      excerpt: String(r.excerpt ?? '').replace(/@@@(end)?hl@@@/g, '').slice(0, 240),
      lastModified: r.lastModified,
    })),
  };
}

function cqlEscape(s) {
  return String(s).replace(/["\\]/g, ' ').slice(0, 200);
}
