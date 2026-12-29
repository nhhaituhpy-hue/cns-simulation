// @vitest-environment node
import { expect, it } from 'vitest';
import { makePayload, samples, solveSample, startScenario, gradeScenario } from '@/modules/operations/vsat/scenario';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';

const runId = crypto.randomUUID();
it('grades the genuine SCPC journal, accepting only engine outcomes even with an exam answer', () => {
  const d = samples[0];
  const evaluate = (payload: Record<string, unknown>) => evaluateScenarioExamResult('vsat', d, payload);
  const state = solveSample(d, runId);
  const payload = makePayload(state);
  expect(gradeScenario(d, state).solved).toBe(true);
  expect(evaluate(makePayload(startScenario(d, runId)))).toMatchObject({ status: 'IN_PROGRESS', solved: false });
  const summary = evaluate({ ...payload, answer: { reasoning: 'CDM' } });
  expect(summary).toMatchObject({ solved: true, status: 'SOLVED', score: 100 });
  expect(summary.checks.length).toBeGreaterThan(0);
  expect(summary.checks.every(check => check.passed && check.labelEn && check.detail === check.labelEn)).toBe(true);
  for (const patch of [{ seq: 9 }, { after: 99 }, { runId: 'prior' }, { accepted: false }, { command: { type: 'fault', source: 'trainer' } }]) {
    const events = [{ ...payload.events[0], ...patch }, ...payload.events.slice(1)];
    expect(evaluate({ ...payload, events })).toMatchObject({ status: 'UNVERIFIED', solved: null });
  }
  expect(evaluate({ ...payload, score: 100 })).toMatchObject({ status: 'UNVERIFIED' });
});

it('reports bilingual criteria and a deterministic technical score; honors a frozen server verdict on release', async () => {
  const { analyzeAttemptEvidence } = await import('@/lib/ai/feedback/attempt-feedback');
  const d = samples[2];
  const solved = makePayload(solveSample(d, runId));
  const summary = evaluateScenarioExamResult('vsat', d, solved);
  expect(summary.status).toBe('SOLVED');
  const expected = { solved: true, score: 100, checks: summary.checks, sourceMode: 'deterministic-only' };
  expect(analyzeAttemptEvidence('vsat', d, solved)).toMatchObject(expected);
  const empty = makePayload(startScenario(d, runId));
  expect(analyzeAttemptEvidence('vsat', d, empty, null, summary)).toMatchObject(expected);
  expect(analyzeAttemptEvidence('vsat', d, { ...empty, technicalSummary: summary })).toMatchObject({ solved: null });
});
