import ResolverModule from '@forge/resolver';
import apiModule, { route, storage } from '@forge/api';
import { scoreIssue, summarise } from './scoring.js';

const Resolver = ResolverModule.default || ResolverModule;
const api = apiModule.default || apiModule;

const resolver = new Resolver();

const ISSUE_FIELDS = 'summary,description,priority,assignee,attachment,issuetype,status,timetracking';

async function fetchIssue(issueKey) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  if (!res.ok) throw new Error(`Jira returned ${res.status} for issue ${issueKey}`);
  return res.json();
}

async function searchIssues(jql, maxResults = 50) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&fields=${ISSUE_FIELDS}&maxResults=${maxResults}`
  );
  if (!res.ok) throw new Error(`Jira search returned ${res.status}`);
  const data = await res.json();
  return data.issues || [];
}

// QA Gate score for a single issue (issue panel).
resolver.define('getIssueScore', async ({ payload }) => {
  const issue = await fetchIssue(payload.issueKey);
  return scoreIssue(issue);
});

// Project dashboard: all open issues, scored, worst first.
resolver.define('getProjectReport', async ({ payload }) => {
  const jql = `project = ${payload.projectKey} AND statusCategory != Done ORDER BY updated DESC`;
  const issues = await searchIssues(jql, 50);
  const scored = issues.map(scoreIssue);
  scored.sort((a, b) => a.score - b.score);
  const settings = (await storage.get('qa-gate-settings')) || {};
  return {
    projectKey: payload.projectKey,
    threshold: typeof settings.threshold === 'number' ? settings.threshold : 80,
    summary: summarise(scored),
    issues: scored,
  };
});

// Threshold setting (stored app-wide; shown on the project page).
resolver.define('getSettings', async () => {
  return (await storage.get('qa-gate-settings')) || { threshold: 80 };
});

resolver.define('saveSettings', async ({ payload }) => {
  const raw = Number(payload.threshold);
  const threshold = Math.min(100, Math.max(0, Number.isFinite(raw) ? raw : 80));
  await storage.set('qa-gate-settings', { threshold });
  return { threshold };
});

export const handler = resolver.getDefinitions();
