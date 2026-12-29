import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AttemptFeedbackCard } from '@/components/scenario/attempt-feedback-card';
import { ScenarioExamCriteria } from '@/components/scenario-exams/scenario-exam-criteria';
import { samples, makePayload, startScenario } from '@/modules/operations/vhf/scenario';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';
import { analyzeAttemptEvidence } from '@/lib/ai/feedback/attempt-feedback';

afterEach(cleanup);

it('labels technical points separately and never reports a missing rubric for native VHF criteria', () => {
  const definition = samples[2];
  const payload = makePayload(startScenario(definition, crypto.randomUUID()));
  const feedback = analyzeAttemptEvidence('vhf', definition, payload);
  const summary = evaluateScenarioExamResult('vhf', definition, payload);
  render(<><AttemptFeedbackCard report={feedback} /><ScenarioExamCriteria moduleId="vhf" summary={summary} /></>);
  expect(screen.queryByText(/Chưa có rubric quy trình/)).toBeNull();
  expect(screen.getAllByText(/Technical score: 0\/100/)).toHaveLength(2);
  expect(screen.getAllByText(/Verify: RX audio/).length).toBeGreaterThan(0);
});
