/**
 * Seed the QA Gate demo project (QGD) with the two issues the demo video
 * script needs: a vague bug that scores NOT TESTABLE and a complete bug
 * that scores 100/100. Idempotent: existing issues with the same summary
 * are left untouched. Prints the live scores computed with the app's own
 * scoring engine from the fields Jira actually returns.
 *
 * Env: FORGE_EMAIL + FORGE_API_TOKEN (Atlassian API token), same pair the
 * Forge deploy workflow already uses. Run: node scripts/seed-demo-issues.mjs
 */
import { readFile } from 'node:fs/promises';
import { scoreIssue, summarise } from '../src/scoring.js';

const SITE = 'https://donguyenthanhluan123.atlassian.net';
const PROJECT = 'QGD';
const email = process.env.FORGE_EMAIL;
const token = process.env.FORGE_API_TOKEN;
if (!email || !token) {
  console.error('FORGE_EMAIL / FORGE_API_TOKEN not set');
  process.exit(1);
}
const auth = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');

async function api(path, options = {}) {
  const res = await fetch(`${SITE}/rest/api/3${path}`, {
    ...options,
    headers: {
      Authorization: auth,
      Accept: 'application/json',
      ...(options.body && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* keep raw */ }
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
  }
  return json;
}

function adf(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((p) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: p }],
    })),
  };
}

const BAD = {
  summary: 'Login broken',
  description: adf(['Broken, please fix']),
};

const GOOD = {
  summary: 'Login shows blank page after wrong password',
  description: adf([
    'Steps to reproduce:',
    '1. Open the login page',
    '2. Enter a valid email and a wrong password',
    '3. Click Log in',
    'Expected: an error message says the password is incorrect and the login form stays visible.',
    'Actual result: the page goes completely blank and the form disappears.',
    'Environment: Chrome 120 on Windows 11, production build.',
    'Screenshot attached showing the blank page.',
  ]),
};

async function search(jql) {
  const body = {
    jql,
    maxResults: 50,
    fields: ['summary', 'description', 'priority', 'assignee', 'attachment', 'issuetype', 'status'],
  };
  try {
    const r = await api('/search/jql', { method: 'POST', body: JSON.stringify(body) });
    return r.issues || [];
  } catch (e) {
    // Older sites only expose /search; fall back once.
    const r = await api(`/search?jql=${encodeURIComponent(jql)}&maxResults=50&fields=${body.fields.join(',')}`);
    return r.issues || [];
  }
}

async function ensureIssue(spec, extraFields) {
  const existing = await search(
    `project = ${PROJECT} AND summary ~ "\\"${spec.summary}\\"" ORDER BY created ASC`,
  );
  const exact = existing.find((i) => i.fields?.summary === spec.summary);
  if (exact) {
    console.log(`exists: ${exact.key} "${spec.summary}"`);
    return exact.key;
  }
  const created = await api('/issue', {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        project: { key: PROJECT },
        issuetype: { name: 'Bug' },
        summary: spec.summary,
        description: spec.description,
        ...extraFields,
      },
    }),
  });
  console.log(`created: ${created.key} "${spec.summary}"`);
  return created.key;
}

async function main() {
  const me = await api('/myself');
  console.log(`authenticated as ${me.displayName} (${me.accountId})`);

  const badKey = await ensureIssue(BAD, {});
  const goodKey = await ensureIssue(GOOD, {
    priority: { name: 'High' },
    assignee: { id: me.accountId },
  });

  // Attach the demo screenshot to the good bug if it has none yet.
  const goodBefore = await api(`/issue/${goodKey}?fields=attachment`);
  if (!(goodBefore.fields?.attachment || []).length) {
    const png = await readFile(new URL('../assets/demo-evidence-blank-login.png', import.meta.url));
    const form = new FormData();
    form.append('file', new Blob([png], { type: 'image/png' }), 'demo-evidence-blank-login.png');
    await api(`/issue/${goodKey}/attachments`, {
      method: 'POST',
      body: form,
      headers: { 'X-Atlassian-Token': 'no-check' },
    });
    console.log(`attached demo-evidence-blank-login.png to ${goodKey}`);
  } else {
    console.log(`${goodKey} already has an attachment`);
  }

  // Verify with the app's own scoring engine on the fields Jira returns.
  const issues = await search(`project = ${PROJECT} AND statusCategory != Done ORDER BY created ASC`);
  const scored = issues.map(scoreIssue).sort((a, b) => a.score - b.score);
  for (const s of scored) {
    const failed = s.checks.filter((c) => !c.passed).map((c) => c.id).join(',') || 'none';
    console.log(`SCORE ${s.key} ${s.score}/100 ${s.level} failed=${failed}`);
  }
  const sum = summarise(scored);
  const below = scored.filter((s) => s.score < 80).length;
  console.log(
    `DASHBOARD total=${sum.total} average=${sum.averageScore} ready=${sum.counts.READY} ` +
    `needsWork=${sum.counts['NEEDS WORK']} notTestable=${sum.counts['NOT TESTABLE']} below80=${below}`,
  );
  console.log(`SEED_KEYS bad=${badKey} good=${goodKey}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
