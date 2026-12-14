import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, issueText, scoreIssue, levelFor, summarise } from '../src/scoring.js';

// --- helpers to build fake Jira REST issues ---------------------------------
function adf(text) {
  return {
    type: 'doc', version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}
function issue({ key = 'PROJ-1', type = 'Bug', summary = 'Login fails', description = '', priority = { name: 'High' }, assignee = { displayName: 'QA' }, attachment = [] } = {}) {
  return { key, fields: { summary, description: description ? adf(description) : null, priority, assignee, attachment, issuetype: { name: type } } };
}

test('adfToText extracts text from ADF', () => {
  const doc = { type: 'doc', version: 1, content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'hello ' }, { type: 'text', text: 'world', marks: [{ type: 'strong' }] }] },
  ]};
  const out = adfToText(doc);
  assert.ok(out.includes('Title'));
  assert.ok(out.includes('hello world'));
});

test('adfToText handles null / empty', () => {
  assert.equal(adfToText(null), '');
  assert.equal(adfToText(undefined), '');
  assert.equal(adfToText({ type: 'doc', version: 1, content: [] }), '');
});

test('levelFor thresholds', () => {
  assert.equal(levelFor(100), 'READY');
  assert.equal(levelFor(80), 'READY');
  assert.equal(levelFor(79), 'NEEDS WORK');
  assert.equal(levelFor(50), 'NEEDS WORK');
  assert.equal(levelFor(49), 'NOT TESTABLE');
  assert.equal(levelFor(0), 'NOT TESTABLE');
});

test('perfect bug scores 100 and is READY', () => {
  const desc = 'Steps to reproduce:\n1. Open login page\n2. Enter wrong password\nExpected: error message shown\nActual result: blank page\nEnvironment: Chrome 120, Windows 11\nScreenshot attached';
  const s = scoreIssue(issue({ description: desc, attachment: [{ id: '1' }] }));
  assert.equal(s.score, 100);
  assert.equal(s.level, 'READY');
  assert.ok(s.checks.every((c) => c.passed));
});

test('empty bug scores 0 and is NOT TESTABLE', () => {
  const s = scoreIssue(issue({ summary: '', description: '', priority: null, assignee: null }));
  assert.equal(s.score, 0);
  assert.equal(s.level, 'NOT TESTABLE');
});

test('bug without repro steps loses 25 points (and no evidence loses 10)', () => {
  const desc = 'Login page shows blank. Expected: login form. Environment: Chrome.';
  const s = scoreIssue(issue({ description: desc }));
  const repro = s.checks.find((c) => c.id === 'repro');
  assert.equal(repro.passed, false);
  assert.equal(s.checks.find((c) => c.id === 'evidence').passed, false);
  assert.equal(s.score, 65);
});

test('story with acceptance criteria scores high', () => {
  const desc = 'As a user I want to reset my password.\nAcceptance Criteria:\n- reset email arrives within 1 minute\nTest notes: verify link expiry.\nStory points: 3';
  const s = scoreIssue(issue({ type: 'Story', description: desc }));
  assert.equal(s.score, 100);
  assert.equal(s.level, 'READY');
});

test('story without acceptance criteria loses 30 points', () => {
  const desc = 'As a user I want to reset my password. Test notes included. Story points: 3';
  const s = scoreIssue(issue({ type: 'Story', description: desc }));
  assert.equal(s.checks.find((c) => c.id === 'acceptance').passed, false);
  assert.equal(s.score, 70);
  assert.equal(s.level, 'NEEDS WORK');
});

test('task uses default profile', () => {
  const s = scoreIssue(issue({ type: 'Task', description: 'Do the thing. Acceptance criteria: done when merged.' }));
  assert.equal(s.type, 'Task');
  assert.ok(s.score >= 80);
});

test('summarise counts levels and average', () => {
  const list = [
    { score: 90, level: 'READY' },
    { score: 60, level: 'NEEDS WORK' },
    { score: 20, level: 'NOT TESTABLE' },
  ];
  const sum = summarise(list);
  assert.equal(sum.total, 3);
  assert.deepEqual(sum.counts, { READY: 1, 'NEEDS WORK': 1, 'NOT TESTABLE': 1 });
  assert.equal(sum.averageScore, 57);
});

test('summarise handles empty list', () => {
  const sum = summarise([]);
  assert.equal(sum.total, 0);
  assert.equal(sum.averageScore, 0);
});

test('issueText returns empty string when no description', () => {
  assert.equal(issueText({ fields: {} }), '');
});

test('story estimate passes via timetracking field alone (no text mention)', () => {
  const desc = 'As a user I want to reset my password.\nAcceptance Criteria:\n- reset email arrives within 1 minute\nTest notes: verify link expiry.';
  const base = issue({ type: 'Story', description: desc });
  assert.equal(scoreIssue(base).checks.find((c) => c.id === 'estimate').passed, false);
  const withField = { ...base, fields: { ...base.fields, timetracking: { originalEstimate: '2h', originalEstimateSeconds: 7200 } } };
  const s = scoreIssue(withField);
  assert.equal(s.checks.find((c) => c.id === 'estimate').passed, true);
  assert.equal(s.score, 100);
});

test('failed checks carry a fix hint, passed checks do not', () => {
  const s = scoreIssue(issue({ summary: '', description: '', priority: null, assignee: null }));
  for (const c of s.checks) {
    assert.equal(c.passed, false);
    assert.ok(typeof c.hint === 'string' && c.hint.length > 10, `hint missing for ${c.id}`);
  }
  const desc = 'Steps to reproduce:\n1. Open login page\nExpected: error\nActual result: blank\nEnvironment: Chrome\nScreenshot attached';
  const ok = scoreIssue(issue({ description: desc, attachment: [{ id: '1' }] }));
  assert.ok(ok.checks.every((c) => c.hint === null));
});
