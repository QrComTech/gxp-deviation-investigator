import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  BarChart, Box, Button, CodeBlock, EmptyState, Heading, Inline, Link, List, ListItem, LoadingButton, Lozenge,
  ProgressBar, SectionMessage, Spinner, Stack, Strong, Text, Tooltip, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const SEVERITY = {
  critical: { appearance: 'removed', label: 'Critical' },
  major: { appearance: 'moved', label: 'Major' },
  minor: { appearance: 'default', label: 'Minor' },
};

function useCall(name, deps) {
  const [state, setState] = useState({ loading: true });
  const run = async (payload) => {
    setState((s) => ({ ...s, loading: true }));
    const res = await invoke(name, payload);
    setState(res.ok ? { loading: false, data: res.data } : { loading: false, error: res.error });
    return res;
  };
  useEffect(() => {
    if (deps.every(Boolean)) run();
  }, deps);
  return [state, run];
}

function Score({ score, status }) {
  const appearance = score >= 90 ? 'success' : 'default';
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">Investigation completeness {score}/100</Heading>
        <Lozenge appearance={score >= 90 ? 'success' : score >= 60 ? 'inprogress' : 'removed'}>{status}</Lozenge>
      </Inline>
      <ProgressBar value={score / 100} appearance={appearance} ariaLabel={`Completeness ${score} of 100`} />
    </Stack>
  );
}

function Findings({ findings }) {
  if (!findings.length) return <Text>No gaps found against the checks.</Text>;
  return (
    <Stack space="space.100">
      {findings.map((f) => (
        <Stack key={f.id} space="space.050">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Lozenge appearance={SEVERITY[f.severity].appearance} isBold>{SEVERITY[f.severity].label}</Lozenge>
            <Text><Strong>{f.title}</Strong></Text>
          </Inline>
          <Text>{f.detail}</Text>
          <Text size="small" color="color.text.subtlest">{f.ref}</Text>
        </Stack>
      ))}
    </Stack>
  );
}

function Similar({ similar }) {
  if (!similar.matches.length) return <Text>No similar deviations found in this project.</Text>;
  return (
    <Stack space="space.100">
      {similar.recurring && (
        <SectionMessage appearance="warning" title={`Recurring: ${similar.recurrenceCount} similar deviations in 12 months`}>
          <Text>Check whether the earlier root causes and CAPAs were effective before closing this one.</Text>
        </SectionMessage>
      )}
      <List type="unordered">
        {similar.matches.map((m) => (
          <ListItem key={m.key}>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text>{m.url ? <Link href={m.url}>{m.key}</Link> : m.key} {m.summary}</Text>
              <Tooltip content={`Shared terms: ${m.sharedTerms.join(', ') || 'none'}`}>
                <Lozenge appearance="new">{Math.round(m.score * 100)}% match</Lozenge>
              </Tooltip>
              {m.sharedEquipment.length > 0 && <Lozenge>{m.sharedEquipment.join(', ')}</Lozenge>}
            </Inline>
            <Text size="small" color="color.text.subtle">Root cause given: {m.rootCause || 'none recorded'}{m.daysApart != null ? ` · ${m.daysApart} days ${m.earlier ? 'earlier' : 'later'}` : ''}</Text>
          </ListItem>
        ))}
      </List>
    </Stack>
  );
}

function Procedures() {
  const [state, run] = useCall('relatedProcedures', [false]);
  const [asked, setAsked] = useState(false);
  if (!asked) {
    return <Button onClick={() => { setAsked(true); run(); }}>Find related procedures in Confluence</Button>;
  }
  if (state.loading) return <Spinner label="Searching Confluence" />;
  if (state.error) return <SectionMessage appearance="error"><Text>{state.error}</Text></SectionMessage>;
  const d = state.data;
  if (!d.available) return <Text>{d.note}</Text>;
  if (!d.results.length) return <Text>No Confluence pages matched {[...d.sopNumbers, ...d.terms].join(', ')}.</Text>;
  return (
    <List type="unordered">
      {d.results.map((r) => (
        <ListItem key={r.url}><Link href={r.url}>{r.title}</Link> <Text size="small">{r.excerpt}</Text></ListItem>
      ))}
    </List>
  );
}

function IssuePanel({ issueKey }) {
  const [state, reload] = useCall('analyseIssue', [issueKey]);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(null);

  if (state.loading && !state.data) return <Spinner label="Checking the investigation" />;
  if (state.error) return <SectionMessage appearance="error"><Text>{state.error}</Text></SectionMessage>;
  const { check, similar, isDeviationRecord, draft } = state.data;

  if (!isDeviationRecord) {
    return (
      <SectionMessage appearance="information" title="Not a deviation record yet">
        <Text>Add the label "deviation" and headed sections (Event, Immediate actions, Impact assessment, Affected batches, Root cause, CAPA, Batch disposition) to the description. The project page "GxP deviations" has a copyable template and sample data.</Text>
      </SectionMessage>
    );
  }

  const post = async () => {
    setPosting(true);
    const res = await invoke('postSummary', { draftId: draft.draftId });
    setPosting(false);
    setPosted(res.ok ? 'Summary posted as a comment.' : res.error);
    if (!res.ok) reload();
  };

  return (
    <Stack space="space.200">
      <Score score={check.score} status={check.status} />
      <Box>
        <Heading size="xsmall">Gaps before QA review</Heading>
        <Findings findings={check.findings} />
      </Box>
      <Box>
        <Heading size="xsmall">Similar past deviations</Heading>
        <Similar similar={similar} />
      </Box>
      <Box>
        <Heading size="xsmall">Related procedures</Heading>
        <Procedures />
      </Box>
      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={posting} onClick={post}>Post summary as comment</LoadingButton>
        <Button onClick={() => reload()}>Re-check</Button>
      </Inline>
      {posted && <Text>{posted}</Text>}
      <Text size="small" color="color.text.subtlest">Checks are rule-based and cite the regulation or guideline behind each one. QA decides batch disposition.</Text>
    </Stack>
  );
}

function ProjectPage({ projectKey }) {
  const [state, reload] = useCall('projectTrends', [projectKey]);
  const [template] = useCall('template', [true]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  const load = async () => {
    setLoading(true);
    const res = await invoke('loadSamples');
    setLoading(false);
    setMessage(res.ok ? `Created ${res.data.created} fictional sample deviations (${res.data.keys.join(', ')}).` : res.error);
    if (res.ok) reload();
  };

  if (state.loading && !state.data) return <Spinner label="Reading deviations" />;
  if (state.error) return <SectionMessage appearance="error"><Text>{state.error}</Text></SectionMessage>;
  const d = state.data;

  return (
    <Stack space="space.300">
      <Text color="color.text.subtle">Deviation records labelled "deviation" in project {projectKey}, with recurrence and completeness checks.</Text>
      {d.total === 0 ? (
        <EmptyState
          header="No deviations yet"
          description='Work items labelled "deviation" appear here. Load fictional sample data for the invented product QRX-101 to try the app.'
          primaryAction={<LoadingButton appearance="primary" isLoading={loading} onClick={load}>Load sample deviations</LoadingButton>}
        />
      ) : (
        <>
          {d.signals.map((s) => (
            <SectionMessage key={s.equipment} appearance="warning" title={s.message}>
              <Text>{s.keys.join(', ')}. Consider a trend investigation and a CAPA for this equipment.</Text>
            </SectionMessage>
          ))}
          <Inline space="space.400" shouldWrap>
            <Box>
              <Heading size="xsmall">Deviations by equipment</Heading>
              <BarChart data={d.equipment.slice(0, 8)} xAccessor="equipment" yAccessor="total" width={420} height={240} />
            </Box>
            <Box>
              <Heading size="xsmall">Deviations by month (occurrence date)</Heading>
              <BarChart data={d.months} xAccessor="month" yAccessor="count" width={420} height={240} />
            </Box>
          </Inline>
          <Box>
            <Heading size="xsmall">Open investigations, least complete first</Heading>
            <List type="unordered">
              {d.open.map((o) => (
                <ListItem key={o.key}>
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    <Text>{o.url ? <Link href={o.url}>{o.key}</Link> : o.key} {o.summary}</Text>
                    <Lozenge appearance={o.score >= 90 ? 'success' : o.score >= 60 ? 'inprogress' : 'removed'}>{o.score}/100</Lozenge>
                    {o.ageDays != null && <Text size="small">open {o.ageDays} days</Text>}
                  </Inline>
                </ListItem>
              ))}
            </List>
          </Box>
        </>
      )}
      {message && <Text>{message}</Text>}
      <Box>
        <Heading size="xsmall">Deviation record template</Heading>
        <Text>Paste into a work item description and add the label "deviation".</Text>
        <CodeBlock language="text" text={template.data ?? ''} />
      </Box>
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  if (!context) return <Spinner label="Loading" />;
  const ext = context.extension ?? {};
  if (ext.type === 'jira:projectPage') return <ProjectPage projectKey={ext.project?.key} />;
  return <IssuePanel issueKey={ext.issue?.key} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
