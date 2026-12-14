/**
 * QA Gate scoring engine — pure functions, no Forge dependencies.
 * Scores a Jira issue 0-100 for QA-readiness: can a tester actually test this ticket?
 * Checks are drawn from real manual-QA practice.
 */

// --- Atlassian Document Format (ADF) -> plain text -------------------------
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  let out = '';
  if (node.type === 'text') out += node.text || '';
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      const piece = adfToText(child);
      if (piece) out += piece;
      // block boundaries become a space/newline so words don't glue together
      if (child.type === 'paragraph' || child.type === 'heading' || child.type === 'bulletList' || child.type === 'orderedList') out += '\n';
    }
  }
  return out;
}

export function issueText(issue) {
  const f = issue.fields || {};
  return adfToText(f.description || '');
}

// --- Check definitions -----------------------------------------------------
// Each check: { id, label, weight (points), test(issue, text) -> boolean }
// Weights per issue-type profile sum to 100.

const BUG_CHECKS = [
  { id: 'summary', label: 'Clear summary (10+ chars)', weight: 10, test: (i) => (i.fields?.summary || '').trim().length >= 10 },
  { id: 'description', label: 'Description present (20+ chars)', weight: 10, test: (i, t) => t.trim().length >= 20 },
  { id: 'repro', label: 'Reproduction steps', weight: 25, test: (i, t) => /repro|steps?\s+to\s+reproduce|how to reproduce|step\s*\d/i.test(t) },
  { id: 'expected', label: 'Expected vs actual result', weight: 15, test: (i, t) => /expected|actual result/i.test(t) },
  { id: 'environment', label: 'Environment info', weight: 10, test: (i, t) => /environ|browser|version|os:|device|platform/i.test(t) },
  { id: 'priority', label: 'Priority set', weight: 10, test: (i) => !!i.fields?.priority },
  { id: 'assignee', label: 'Assignee set', weight: 10, test: (i) => !!i.fields?.assignee },
  { id: 'evidence', label: 'Screenshot / attachment', weight: 10, test: (i, t) => (i.fields?.attachment || []).length > 0 || /screenshot|attachment|video|screen ?recording/i.test(t) },
];

const STORY_CHECKS = [
  { id: 'summary', label: 'Clear summary (10+ chars)', weight: 10, test: (i) => (i.fields?.summary || '').trim().length >= 10 },
  { id: 'description', label: 'Description present (20+ chars)', weight: 10, test: (i, t) => t.trim().length >= 20 },
  { id: 'acceptance', label: 'Acceptance criteria', weight: 30, test: (i, t) => /acceptance criteria|\bAC\b|acceptance:/i.test(t) },
  { id: 'testnotes', label: 'Test notes / test cases', weight: 15, test: (i, t) => /test case|test note|how to test|testing:/i.test(t) },
  { id: 'priority', label: 'Priority set', weight: 10, test: (i) => !!i.fields?.priority },
  { id: 'assignee', label: 'Assignee set', weight: 10, test: (i) => !!i.fields?.assignee },
  { id: 'estimate', label: 'Estimate present', weight: 15, test: (i, t) => !!(i.fields?.timetracking?.originalEstimate) || /story points?|estimate|points?:?\s*\d/i.test(t) },
];

const DEFAULT_CHECKS = [
  { id: 'summary', label: 'Clear summary (10+ chars)', weight: 15, test: (i) => (i.fields?.summary || '').trim().length >= 10 },
  { id: 'description', label: 'Description present (20+ chars)', weight: 20, test: (i, t) => t.trim().length >= 20 },
  { id: 'acceptance', label: 'Acceptance criteria', weight: 25, test: (i, t) => /acceptance criteria|\bAC\b|acceptance:/i.test(t) },
  { id: 'priority', label: 'Priority set', weight: 15, test: (i) => !!i.fields?.priority },
  { id: 'assignee', label: 'Assignee set', weight: 15, test: (i) => !!i.fields?.assignee },
  { id: 'evidence', label: 'Attachment / link / evidence', weight: 10, test: (i, t) => (i.fields?.attachment || []).length > 0 || /http|attachment|screenshot/i.test(t) },
];


// One-line fix hint per check id, shown under a failed check in the issue panel.
export const CHECK_HINTS = {
  summary: 'Rewrite the summary so a tester knows what is broken without opening the ticket (10+ chars).',
  description: 'Add a description (20+ chars): what happens, where, and for whom.',
  repro: 'Add numbered reproduction steps a tester can follow from a clean state.',
  expected: 'State the expected result and the actual result side by side.',
  environment: 'Note the environment: browser/app version, OS or device, and build if known.',
  priority: 'Set a priority so QA can order the test queue.',
  assignee: 'Assign an owner so test questions have somewhere to go.',
  evidence: 'Attach a screenshot, video or log showing the problem.',
  acceptance: 'Add acceptance criteria: the conditions that must hold for this to pass.',
  testnotes: 'Add test notes: what to test, edge cases, and what is out of scope.',
  estimate: 'Add an estimate (original estimate or story points) so QA can plan the effort.',
};

function checksFor(issue) {
  const type = (issue.fields?.issuetype?.name || '').toLowerCase();
  if (type === 'bug') return BUG_CHECKS;
  if (type === 'story') return STORY_CHECKS;
  return DEFAULT_CHECKS;
}

export function levelFor(score) {
  if (score >= 80) return 'READY';
  if (score >= 50) return 'NEEDS WORK';
  return 'NOT TESTABLE';
}

/**
 * Score one Jira issue (REST API shape: { key, fields: {...} }).
 * Returns { key, type, score, level, checks: [{ id, label, weight, passed }] }.
 */
export function scoreIssue(issue) {
  const text = issueText(issue);
  const checks = checksFor(issue);
  let score = 0;
  const results = checks.map((c) => {
    let passed = false;
    try { passed = !!c.test(issue, text); } catch { passed = false; }
    if (passed) score += c.weight;
    return { id: c.id, label: c.label, weight: c.weight, passed, hint: passed ? null : (CHECK_HINTS[c.id] || null) };
  });
  return {
    key: issue.key,
    type: issue.fields?.issuetype?.name || 'Unknown',
    score,
    level: levelFor(score),
    checks: results,
  };
}

/** Summarise a list of scored issues for the dashboard. */
export function summarise(scored) {
  const counts = { READY: 0, 'NEEDS WORK': 0, 'NOT TESTABLE': 0 };
  for (const s of scored) counts[s.level] = (counts[s.level] || 0) + 1;
  const avg = scored.length
    ? Math.round(scored.reduce((a, s) => a + s.score, 0) / scored.length)
    : 0;
  return { total: scored.length, counts, averageScore: avg };
}
