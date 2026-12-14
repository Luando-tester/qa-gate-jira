import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text, Heading, SectionMessage, Button, Textfield,
  Stack, Inline, Lozenge, Spinner,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';

const LEVEL_APPEARANCE = { READY: 'success', 'NEEDS WORK': 'moved', 'NOT TESTABLE': 'removed' };
const LEVEL_LABEL = {
  READY: 'Ready to test',
  'NEEDS WORK': 'Needs work',
  'NOT TESTABLE': 'Not testable',
};

function ScoreLozenge({ score, level }) {
  return (
    <Inline space="space.100" alignInline="start">
      <Text><strong>{score}/100</strong></Text>
      <Lozenge appearance={LEVEL_APPEARANCE[level] || 'default'}>{LEVEL_LABEL[level] || level}</Lozenge>
    </Inline>
  );
}

function IssuePanel({ issueKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getIssueScore', { issueKey }).then(setData).catch((e) => setError(String(e)));
  }, [issueKey]);

  if (error) return <SectionMessage title="QA Gate error" appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner size="medium" label="Scoring issue…" />;

  return (
    <Stack space="space.200">
      <Heading size="medium">QA Gate — can a tester test this?</Heading>
      <ScoreLozenge score={data.score} level={data.level} />
      {data.level === 'NOT TESTABLE' && (
        <SectionMessage title="Not testable yet" appearance="warning">
          <Text>This {data.type.toLowerCase()} is missing information a tester needs. Fix the failed checks below before it goes to QA.</Text>
        </SectionMessage>
      )}
      <Stack space="space.100">
        {data.checks.map((c) => (
          <Stack key={c.id} space="space.050">
            <Text>{c.passed ? '✓' : '✗'} {c.label} ({c.weight} pts)</Text>
            {!c.passed && c.hint ? <Text>↳ {c.hint}</Text> : null}
          </Stack>
        ))}
      </Stack>
      <Text>Score {data.score}/100 — threshold 80 to be Ready. Checks come from real manual-QA practice: repro steps, expected vs actual, environment, acceptance criteria, evidence.</Text>
    </Stack>
  );
}

function ProjectPage({ projectKey }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [threshold, setThreshold] = useState('80');
  const [saved, setSaved] = useState('');

  const load = () => {
    setReport(null);
    invoke('getProjectReport', { projectKey }).then((r) => {
      setReport(r);
      setThreshold(String(r.threshold));
    }).catch((e) => setError(String(e)));
  };

  useEffect(load, [projectKey]);

  const saveThreshold = async () => {
    const r = await invoke('saveSettings', { threshold: Number(threshold) });
    setSaved(`Saved — Ready threshold is now ${r.threshold}.`);
    load();
  };

  if (error) return <SectionMessage title="QA Gate error" appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!report) return <Spinner size="medium" label="Scanning project…" />;

  const { summary, issues } = report;
  const below = issues.filter((i) => i.score < report.threshold);

  return (
    <Stack space="space.200">
      <Heading size="large">QA Gate Dashboard — {projectKey}</Heading>
      <Text>
        {summary.total} open issues scanned · average score {summary.averageScore}/100 ·{' '}
        {summary.counts.READY} ready · {summary.counts['NEEDS WORK']} need work ·{' '}
        {summary.counts['NOT TESTABLE']} not testable · {below.length} below the {report.threshold} threshold.
      </Text>
      <Inline space="space.100" alignBlock="center">
        <Text>Ready threshold:</Text>
        <Textfield value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        <Button appearance="primary" onClick={saveThreshold}>Save</Button>
        {saved ? <Text>{saved}</Text> : null}
      </Inline>
      {below.length === 0 ? (
        <SectionMessage title="All clear" appearance="confirmation">
          <Text>Every open issue meets the QA bar. Nothing is blocked on missing test information.</Text>
        </SectionMessage>
      ) : (
        <Stack space="space.100">
          <Heading size="medium">Needs QA attention (worst first)</Heading>
          {below.map((i) => (
            <Text key={i.key}>
              <strong>{i.key}</strong> — {i.score}/100 · {LEVEL_LABEL[i.level]} ·{' '}
              {i.checks.filter((c) => !c.passed).map((c) => c.label).join('; ')}
            </Text>
          ))}
        </Stack>
      )}
      <Text>QA Gate scores each issue on repro steps, expected vs actual, environment, acceptance criteria and evidence — the things a manual tester actually needs before starting.</Text>
    </Stack>
  );
}

const App = () => {
  const [context, setContext] = useState(null);

  useEffect(() => {
    view.getContext().then(setContext);
  }, []);

  if (!context) return <Spinner size="medium" label="Loading…" />;

  const issueKey = context.extension?.issue?.key;
  const projectKey = context.extension?.project?.key;

  if (issueKey) return <IssuePanel issueKey={issueKey} />;
  if (projectKey) return <ProjectPage projectKey={projectKey} />;
  return <Text>QA Gate — open a Jira issue or project page to see the QA-readiness score.</Text>;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
