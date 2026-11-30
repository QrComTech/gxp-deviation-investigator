import * as resolverModule from '@forge/resolver';

// "type": "module" makes the bundler expose the CommonJS package as a namespace; take its default export.
const Resolver = resolverModule.default?.default ?? resolverModule.default ?? resolverModule;
import {
  analyseIssue, projectTrends, relatedProcedures, postSummary, loadSamples, errorMessage,
} from './service.js';
import { DEVIATION_TEMPLATE } from './core/samples.js';

// ---- Jira UI (issue panel, project page) ----------------------------------------------------

const resolver = new Resolver();

const safe = (fn) => async (req) => {
  try {
    return { ok: true, data: await fn(req) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
};

resolver.define('analyseIssue', safe(({ context }) =>
  analyseIssue({ issueKey: context.extension?.issue?.key, siteUrl: context.siteUrl })));

resolver.define('projectTrends', safe(({ payload, context }) =>
  projectTrends({ projectKey: context.extension?.project?.key, siteUrl: context.siteUrl, windowDays: payload?.windowDays })));

resolver.define('relatedProcedures', safe(({ context }) =>
  relatedProcedures({ issueKey: context.extension?.issue?.key, siteUrl: context.siteUrl })));

resolver.define('postSummary', safe(({ payload, context }) =>
  postSummary({ issueKey: context.extension?.issue?.key, siteUrl: context.siteUrl, draftId: payload?.draftId })));

resolver.define('loadSamples', safe(({ context }) =>
  loadSamples({ projectKey: context.extension?.project?.key })));

resolver.define('template', safe(() => DEVIATION_TEMPLATE));

export const handler = resolver.getDefinitions();

// ---- Rovo actions, also exposed as MCP tools ------------------------------------------------
// Actions return text: Rovo passes it to the model, so it stays compact and cites keys.

function siteFrom(payload) {
  const url = payload?.context?.jira?.url;
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return undefined;
  }
}

function issueFrom(payload) {
  return payload?.issueKey || payload?.context?.jira?.issueKey;
}

const action = (fn) => async (payload) => {
  try {
    return JSON.stringify(await fn(payload));
  } catch (err) {
    return JSON.stringify({ error: errorMessage(err) });
  }
};

export const checkInvestigationAction = action(async (payload) => {
  const a = await analyseIssue({ issueKey: issueFrom(payload), siteUrl: siteFrom(payload), targetDays: payload?.targetDays });
  return {
    issue: a.issue,
    score: a.check.score,
    status: a.check.status,
    classification: a.check.classification,
    ageDays: a.check.ageDays,
    findings: a.check.findings,
    recurrenceCount: a.similar.recurrenceCount,
  };
});

export const findSimilarAction = action(async (payload) => {
  const a = await analyseIssue({ issueKey: issueFrom(payload), siteUrl: siteFrom(payload) });
  return { issue: a.issue, comparedWith: a.corpusSize, ...a.similar };
});

export const trendsAction = action((payload) =>
  projectTrends({ projectKey: payload?.projectKey, siteUrl: siteFrom(payload), windowDays: payload?.windowDays }));

export const proceduresAction = action((payload) =>
  relatedProcedures({ issueKey: issueFrom(payload), siteUrl: siteFrom(payload) }));

export const draftSummaryAction = action(async (payload) => {
  const a = await analyseIssue({ issueKey: issueFrom(payload), siteUrl: siteFrom(payload) });
  return a.draft;
});

export const postSummaryAction = action((payload) =>
  postSummary({ issueKey: issueFrom(payload), siteUrl: siteFrom(payload), draftId: payload?.draftId }));
