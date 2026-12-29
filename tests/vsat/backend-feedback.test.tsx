import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AttemptFeedbackCard } from '@/components/scenario/attempt-feedback-card';
import { ScenarioExamCriteria } from '@/components/scenario-exams/scenario-exam-criteria';
import { samples, makePayload, solveSample } from '@/modules/operations/vsat/scenario';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';
import { analyzeAttemptEvidence } from '@/lib/ai/feedback/attempt-feedback';
import { presentExamCriterion } from '@/lib/scenario-exams/evidence-presentation';

afterEach(cleanup);

it('shows the verified score and bilingual actions in the examiner and learner views, not generic PMDT IDs', () => {
  const d = samples[0];
  const payload = makePayload(solveSample(d, crypto.randomUUID()));
  const feedback = analyzeAttemptEvidence('vsat', d, payload);
  const summary = evaluateScenarioExamResult('vsat', d, payload);
  render(<><AttemptFeedbackCard report={feedback} /><ScenarioExamCriteria moduleId="vsat" summary={summary} /></>);
  expect(screen.getAllByText(/Technical score: 100\/100/)).toHaveLength(2);
  expect(screen.queryByText(/Chưa có rubric quy trình/)).toBeNull();
  for (const check of summary.checks) {
    expect(presentExamCriterion(check, 'vsat')).toEqual({ label: check.label, detail: check.labelEn });
  }
});
