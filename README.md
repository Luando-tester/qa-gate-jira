# QA Gate for Jira — Codegeist 2026

**Category:** Apps for Software Teams
**Hackathon:** Codegeist 2026 (codegeist2026.devpost.com)
**Deadline:** 2026-12-22 12:00 PM PT = **2026-12-23 03:00 VN**
**Status:** scaffold + core code written 2026-12-10. NOT yet deployed — needs Luân's Atlassian account (see PLAN.md).

## What it is

A Forge app that audits every Jira issue for **QA-readiness** — can a tester actually test this
ticket? It scores each issue 0–100 against checks drawn from real manual-QA practice:

- **Bug:** clear summary, description, reproduction steps, expected vs actual result,
  environment info, priority, assignee, screenshot/attachment evidence.
- **Story/Task:** acceptance criteria, description, test notes, priority, assignee, estimate.

## Modules

- `jira:issuePanel` — "QA Gate" panel on every issue: score + pass/fail checklist.
- `jira:projectPage` — "QA Gate Dashboard": all open issues in the project, worst-first,
  with counts (Ready / Needs work / Not testable) and a configurable threshold.

Read-only app: it never writes to Jira (`read:jira-work` + `storage:app` only).
No Forge LLMs, no paid APIs, no third-party services.

## Project layout

```
qa-gate-jira/
  manifest.yml          Forge manifest (modules, scopes, runtime)
  package.json
  src/
    index.js            resolver definitions (issue score, project report, settings)
    scoring.js          pure scoring engine + ADF text extraction (unit-tested)
    frontend/index.jsx  UI Kit app (issue panel + project page)
  test/
    scoring.test.js     node:test unit tests for the scoring engine
```

## Build / test (no Atlassian account needed)

```bash
cd qa-gate-jira
npm install
npm test            # scoring engine unit tests (node:test)
npx forge lint      # Forge manifest + source validation
```

## Deploy / install (needs Luân's Atlassian account — see PLAN.md)

```bash
cd qa-gate-jira
forge login                 # or FORGE_EMAIL + FORGE_API_TOKEN
forge register              # assigns the real app id (replaces placeholder in manifest.yml)
forge deploy -e production
forge install -e production --site <your-site>.atlassian.net --product jira
# then create a public installation link for the judges:
# https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app
```

## Submission checklist (Devpost, Luân submits)

- [ ] Installation link for judges (public share link)
- [ ] Demo video < 5 min, public on YouTube (screen + machine voice, no facecam)
- [ ] Category: Apps for Software Teams
- [ ] Text description + how it meets the Forge requirement
- [ ] Submit before 2026-12-23 03:00 VN (target: 2026-12-21, 2-day rule)
