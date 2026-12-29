import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CandidateExamItem } from '@/components/scenario-exams/candidate-exam-item';
import type { CandidateScenarioExamItem, CandidateScenarioExamResult, CandidateScenarioExamSession } from '@/lib/scenario-exams/types';
import { buildCandidateScenarioExamResult, cacheCandidateAnswer, cacheCandidateScenarioExamResult, readCandidateScenarioExamResult } from '@/lib/scenario-exams/browser-results';
import { samples, scenarioBrief } from '@/modules/operations/vsat/scenario';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';

const save = vi.hoisted(() => vi.fn<(id: string, result: CandidateScenarioExamResult, base: unknown) => Promise<{ ok: boolean; message: string }>>());
vi.mock('@/lib/scenario-exams/actions', () => ({ saveScenarioExamItemAction: save, submitScenarioExamItemAction: vi.fn(), expireScenarioExamSessionAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

const def = samples[2];
function item(): CandidateScenarioExamItem {
  return { id: crypto.randomUUID(), moduleId: 'vsat', sessionId: crypto.randomUUID(), subjectId: crypto.randomUUID(),
    examName: 'Exam', candidateName: 'Candidate', candidateUnit: 'TST', scenarioName: def.name, revision: 3,
    definition: scenarioBrief(def), startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 600000).toISOString() };
}

it('saves a real TDMA pointing exercise, restores the server draft and scopes the next run to a new item', async () => {
  const a = item();
  save.mockResolvedValue({ ok: true, message: 'Saved' });
  const first = render(<CandidateExamItem item={a} />);
  const open = async () => {
    const station = within(await screen.findByRole('region', { name: 'VSAT TST' }, { timeout: 4000 }));
    expect(screen.queryByText(/Điều kiện mô phỏng|Hướng dẫn giải|Trạng thái kỹ thuật|SOLVED/)).toBeNull();
    expect(screen.getByText(def.descriptionEn)).toBeTruthy();
    fireEvent.click(station.getByRole('button', { name: 'EN' }));
    fireEvent.click(station.getByRole('button', { name: 'Block diagram' }));
    return station;
  };
  const station = await open();
  fireEvent.change(station.getByLabelText('Object'), { target: { value: 'antenna' } });
  fireEvent.click(station.getByRole('button', { name: 'Link' }));
  const azimuth = station.getByLabelText(/Azimuth/);
  expect(azimuth).toHaveValue(184);
  fireEvent.change(azimuth, { target: { value: '180' } });
  fireEvent.click(station.getByRole('button', { name: 'Apply' }));
  fireEvent.click(station.getByRole('button', { name: 'Block diagram' }));
  fireEvent.change(station.getByLabelText('Object'), { target: { value: 'antenna' } });
  fireEvent.change(screen.getByLabelText(/Căn cứ chẩn đoán/), { target: { value: 'C/N' } });
  fireEvent.click(screen.getByText(/Lưu bài làm/));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const [, draft, base] = save.mock.calls[0];
  expect(base).toEqual({});
  expect(draft.payload).toMatchObject({ runId: a.id, answer: { reasoning: 'C/N' } });
  expect(evaluateScenarioExamResult('vsat', def, draft.payload)).toMatchObject({ status: 'SOLVED', score: 100 });
  expect(JSON.stringify(draft)).not.toMatch(/"steps"|"targets"|"faults"|"score"|"reference"/);
  first.unmount();
  cacheCandidateAnswer(a.sessionId, a.id, { suspectedFault: '', reasoning: 'stale', remediation: '' });
  const next = render(<CandidateExamItem item={{ ...a, vsatDraft: draft }} />);
  const resumed = await open();
  fireEvent.click(resumed.getByRole('button', { name: 'Link' }));
  expect(resumed.getByLabelText(/Azimuth/)).toHaveValue(180);
  expect(screen.getByDisplayValue('C/N')).toBeTruthy();
  fireEvent.click(screen.getByText(/Lưu bài làm/));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][2]).toEqual(draft.payload.answer);
  next.rerender(<CandidateExamItem item={item()} />);
  const fresh = await open();
  fireEvent.click(fresh.getByRole('button', { name: 'Link' }));
  expect(fresh.getByLabelText(/Azimuth/)).toHaveValue(184);
  expect(screen.queryByDisplayValue('C/N')).toBeNull();
}, 12000);

it('cannot overwrite an incompatible saved draft with an empty initial state', async () => {
  const a = item();
  const invalid = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 10, events: [{ command: { type: 'set' } }] });
  render(<CandidateExamItem item={{ ...a, vsatDraft: invalid }} />);
  await screen.findByText(/Unable to load VSAT/);
  fireEvent.click(screen.getByText(/Lưu bài làm/));
  await screen.findByText(/Simulator chưa sẵn sàng/);
  expect(save).not.toHaveBeenCalled();
});

it('finishes with the accepted draft, not stale browser data from a second tab', () => {
  const a = item();
  const session: CandidateScenarioExamSession = { ...a, id: a.sessionId, examId: crypto.randomUUID(), status: 'in_progress', submittedAt: null,
    subjects: [{ id: a.subjectId, moduleId: 'vsat', status: 'in_progress', sessionItemId: a.id, revision: a.revision,
      scenarioId: a.definition.id, scenarioName: a.scenarioName, startedAt: a.startedAt, submittedAt: null, position: 1 }] };
  const cached = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [] });
  cacheCandidateScenarioExamResult(session.id, cached);
  expect(readCandidateScenarioExamResult(session, session.subjects[0])).toEqual(cached);
  expect(readCandidateScenarioExamResult(session, { ...session.subjects[0], hasSavedResult: true })).toBeNull();
});

it('shows the simulation budget separately from the exam deadline and protects a full log from overflow', async () => {
  const { evidenceLimit, startScenario, makePayload } = await import('@/modules/operations/vsat/scenario');
  const { transition } = await import('@/modules/operations/vsat/engine');
  const assigned = item();
  let state = startScenario(def, assigned.id);
  for (let i = 0; i < evidenceLimit; i++) state = transition(state, { type: 'inspect', key: 'antenna', source: 'diagram' });
  const draft = buildCandidateScenarioExamResult(assigned, makePayload(state));
  render(<CandidateExamItem item={{ ...assigned, vsatDraft: draft }} />);
  const station = await screen.findByRole('region', { name: 'VSAT TST' }, { timeout: 4000 });
  expect(screen.getByText(/Simulation time/)).toHaveTextContent(`${def.timeLimitSeconds} s`);
  expect(screen.getByText(/Evidence log full/)).toBeTruthy();
  expect(within(station).getByRole('slider', { name: 'Tốc độ' })).toBeDisabled();
  fireEvent.click(within(station).getByRole('button', { name: 'Sơ đồ khối' }));
  expect(within(station).getByLabelText('Đối tượng')).toBeDisabled();
  expect(screen.getByText(/Lưu bài làm/)).toBeEnabled();
});
