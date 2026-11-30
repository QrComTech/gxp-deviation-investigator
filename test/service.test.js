// Exercises the service layer end to end against a fake Jira/Confluence REST API, so the request
// paths, pagination, ADF conversion and error mapping are covered without a live site.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { textToAdf } from '../src/core/adf.js';
import { sampleDeviations } from '../src/core/samples.js';

const calls = [];
const issues = new Map();
let confluenceStatus = 200;

function seed() {
  issues.clear();
  sampleDeviations().forEach((s, i) => {
    const key = `QA-${i + 1}`;
    issues.set(key, {
      key,
      fields: {
        summary: s.summary,
        description: textToAdf(s.text),
        created: new Date().toISOString(),
        resolutiondate: null, // workflow without resolutions: "done" comes from the status category
        status: { name: s.done ? 'Done' : 'In Progress', statusCategory: { key: s.done ? 'done' : 'indeterminate' } },
        project: { key: 'QA' },
        labels: ['deviation'],
        issuelinks: s.id === 'bal-1'
          ? [{ outwardIssue: { key: 'QA-99', fields: { summary: 'CAPA: calibration reminders', issuetype: { name: 'Task' } } } }]
          : [],
      },
    });
  });
}

const json = (status, body) => ({
  status, ok: status >= 200 && status < 300,
  json: async () => body, text: async () => JSON.stringify(body),
});

async function requestJira(path, opts = {}) {
  const p = String(path);
  calls.push({ p, method: opts.method ?? 'GET', body: opts.body });
  let m;
  if ((m = p.match(/^\/rest\/api\/3\/issue\/([A-Z0-9-]+)\?fields=/))) {
    return issues.has(m[1]) ? json(200, issues.get(m[1])) : json(404, {});
  }
  if (p === '/rest/api/3/search/jql') {
    const body = JSON.parse(opts.body);
    const all = [...issues.values()];
    const start = body.nextPageToken ? Number(body.nextPageToken) : 0;
    const pageSize = 3; // force pagination
    const page = all.slice(start, start + pageSize);
    return json(200, { issues: page, ...(start + pageSize < all.length ? { nextPageToken: String(start + pageSize) } : {}) });
  }
  if ((m = p.match(/^\/rest\/api\/3\/issue\/([A-Z0-9-]+)\/comment$/))) return json(201, { id: '1' });
  if (p.startsWith('/rest/api/3/issue/createmeta/QA/issuetypes')) {
    return json(200, { issueTypes: [{ id: '5', name: 'Sub-task', subtask: true }, { id: '10', name: 'Task', subtask: false }] });
  }
  if (p === '/rest/api/3/issue' && opts.method === 'POST') {
    const key = `QA-${100 + calls.filter((c) => c.p === '/rest/api/3/issue').length}`;
    return json(201, { key });
  }
  if ((m = p.match(/^\/rest\/api\/3\/issue\/([A-Z0-9-]+)\/transitions$/))) {
    return opts.method === 'POST'
      ? json(204, null)
      : json(200, { transitions: [{ id: '11', to: { statusCategory: { key: 'indeterminate' } } }, { id: '31', to: { statusCategory: { key: 'done' } } }] });
  }
  return json(500, { p });
}

async function requestConfluence(path) {
  calls.push({ p: String(path), method: 'GET' });
  if (confluenceStatus !== 200) return json(confluenceStatus, {});
  return json(200, {
    _links: { base: 'https://example.atlassian.net/wiki' },
    results: [{ content: { title: 'SOP-PRD-114 Tablet compression' }, url: '/spaces/QA/pages/1', excerpt: '@@@hl@@@punch@@@endhl@@@ inspection' }],
  });
}

mock.module('@forge/api', {
  defaultExport: { asUser: () => ({ requestJira, requestConfluence }) },
  namedExports: {
    route: (strings, ...values) => strings.reduce((acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
  },
});

const service = await import('../src/service.js');

test('analyseIssue reads the issue, pages through the project and flags the recurrence', async () => {
  seed();
  calls.length = 0;
  const a = await service.analyseIssue({ issueKey: 'qa-3', siteUrl: 'https://example.atlassian.net' });
  assert.equal(a.issue.key, 'QA-3');
  assert.equal(a.corpusSize, 8);
  assert.equal(calls.filter((c) => c.p === '/rest/api/3/search/jql').length, 3, 'paginated');
  const jql = JSON.parse(calls.find((c) => c.p === '/rest/api/3/search/jql').body).jql;
  assert.equal(jql, 'project = "QA" AND labels = "deviation" AND created >= -400d ORDER BY created DESC');
  assert.equal(a.similar.recurring, true);
  assert.deepEqual(a.similar.matches.slice(0, 2).map((m) => m.key).sort(), ['QA-1', 'QA-2']);
  assert.equal(a.similar.matches[0].url.startsWith('https://example.atlassian.net/browse/QA-'), true);
  assert.ok(a.check.findings.some((f) => f.id === 'capa-recurrence'));
});

test('a linked CAPA work item is recognised', async () => {
  seed();
  const a = await service.analyseIssue({ issueKey: 'QA-5' });
  assert.ok(!a.check.findings.some((f) => f.id === 'capa'));
});

test('invalid keys are rejected before any request', async () => {
  calls.length = 0;
  await assert.rejects(service.analyseIssue({ issueKey: 'QA-1" OR 1=1' }), /not a Jira work item key/);
  await assert.rejects(service.projectTrends({ projectKey: 'qa" OR project != "x' }), /not a Jira project key/);
  assert.equal(calls.length, 0);
});

test('missing issues map to a user-facing message', async () => {
  seed();
  await assert.rejects(service.analyseIssue({ issueKey: 'QA-404' }), (e) => {
    assert.equal(service.errorMessage(e), 'Not found, or you do not have permission to see it.');
    return true;
  });
});

test('projectTrends returns clusters and open investigations sorted by completeness', async () => {
  seed();
  const t = await service.projectTrends({ projectKey: 'QA', windowDays: 365 });
  assert.equal(t.total, 8);
  assert.ok(t.signals.some((s) => s.equipment === 'TAB-02'));
  const scores = t.open.map((o) => o.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => a - b));
  assert.ok(t.open.every((o) => o.key));
});

test('postSummary posts exactly the confirmed draft, naming other work items by key only', async () => {
  seed();
  const { draft } = await service.analyseIssue({ issueKey: 'QA-3' });
  calls.length = 0;
  const r = await service.postSummary({ issueKey: 'QA-3', draftId: draft.draftId });
  assert.equal(r.posted, true);
  const post = calls.find((c) => c.p === '/rest/api/3/issue/QA-3/comment');
  const body = JSON.parse(post.body).body;
  assert.equal(body.type, 'doc');
  const flat = JSON.stringify(body);
  assert.match(flat, /Other batches not evaluated/);
  assert.match(flat, /QA-1/);
  assert.doesNotMatch(flat, /punches not polished/, 'no root-cause text from other work items');
  assert.doesNotMatch(flat, /Tablet press TAB-02: punch sticking/, 'no summaries of other work items');
});

test('postSummary refuses a stale or missing draft', async () => {
  seed();
  calls.length = 0;
  await assert.rejects(service.postSummary({ issueKey: 'QA-3' }), /record changed/);
  await assert.rejects(service.postSummary({ issueKey: 'QA-3', draftId: 'deadbeefdeadbeef' }), /record changed/);
  assert.equal(calls.filter((c) => c.p.endsWith('/comment')).length, 0);
});

test('done status category counts as resolved without a resolution field', async () => {
  seed();
  const t = await service.projectTrends({ projectKey: 'QA' });
  assert.equal(t.open.length, sampleDeviations().filter((s) => !s.done).length);
});

test('project page and issue panel give the same score', async () => {
  seed();
  const t = await service.projectTrends({ projectKey: 'QA' });
  for (const o of t.open) {
    const a = await service.analyseIssue({ issueKey: o.key });
    assert.equal(o.score, a.check.score, o.key);
  }
});

test('loadSamples creates every sample and closes the finished ones', async () => {
  calls.length = 0;
  const r = await service.loadSamples({ projectKey: 'QA' });
  assert.equal(r.created, sampleDeviations().length);
  const creates = calls.filter((c) => c.p === '/rest/api/3/issue' && c.method === 'POST');
  assert.equal(JSON.parse(creates[0].body).fields.issuetype.id, '10', 'skips sub-task types');
  assert.deepEqual(JSON.parse(creates[0].body).fields.labels, ['deviation', 'gxp-sample-data']);
  const closes = calls.filter((c) => c.p.endsWith('/transitions') && c.method === 'POST');
  assert.equal(closes.length, sampleDeviations().filter((s) => s.done).length);
  assert.equal(JSON.parse(closes[0].body).transition.id, '31');
});

test('relatedProcedures searches Confluence by SOP number and terms, and degrades when not connected', async () => {
  seed();
  confluenceStatus = 200;
  calls.length = 0;
  const r = await service.relatedProcedures({ issueKey: 'QA-1' });
  assert.deepEqual(r.sopNumbers, ['SOP-PRD-114']);
  assert.equal(r.results[0].url, 'https://example.atlassian.net/wiki/spaces/QA/pages/1');
  assert.equal(r.results[0].excerpt, 'punch inspection');
  assert.match(decodeURIComponent(calls.at(-1).p), /title ~ "SOP-PRD-114"/);
  confluenceStatus = 403;
  const r2 = await service.relatedProcedures({ issueKey: 'QA-1' });
  assert.equal(r2.available, false);
  confluenceStatus = 200;
});
