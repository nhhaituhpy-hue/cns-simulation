import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CandidateExamItem } from '@/components/scenario-exams/candidate-exam-item';
import type { CandidateScenarioExamItem, CandidateScenarioExamSession } from '@/lib/scenario-exams/types';
import type { State } from '@/modules/operations/vhf/engine';
import { samples, scenarioBrief } from '@/modules/operations/vhf/scenario';
import { buildCandidateScenarioExamResult, cacheCandidateAnswer, cacheCandidateScenarioExamResult, readCandidateAnswer, readCandidateScenarioExamResult } from '@/lib/scenario-exams/browser-results';

const save = vi.hoisted(() => vi.fn(async () => ({ ok: true, message: 'Saved' })));
const submit = vi.hoisted(() => vi.fn(async () => ({ ok: true, message: 'Submitted' })));
vi.mock('@/lib/scenario-exams/actions', () => ({ saveScenarioExamItemAction: save, submitScenarioExamItemAction: submit, expireScenarioExamSessionAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/modules/operations/vhf/VhfSimulator', () => ({
  VhfSimulator({ initialState, training, onState }: { initialState: State; training?: boolean; onState: (state: State) => void }) {
    return <button onClick={() => onState({ ...initialState, now: initialState.now + 1 })}>
      {training ? 'training' : 'free'}:{initialState.runId}:{initialState.now}
    </button>;
  },
}));

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); vi.clearAllMocks(); });
function item(): CandidateScenarioExamItem {
  return { id: crypto.randomUUID(), moduleId: 'vhf', sessionId: crypto.randomUUID(), subjectId: crypto.randomUUID(),
    examName: 'Exam', candidateName: 'Candidate', candidateUnit: 'TST', scenarioName: samples[2].name, revision: 3,
    definition: scenarioBrief(samples[2]), startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 600000).toISOString() };
}

it('mounts in training mode without live grades, registers fresh evidence and clears it across items', async () => {
  const a = item();
  const { rerender } = render(<CandidateExamItem item={a} />);
  fireEvent.click(await screen.findByText(`training:${a.id}:0`));
  expect(screen.queryByText(/Trạng thái kỹ thuật/)).toBeNull();
  fireEvent.click(screen.getByText('Lưu bài làm'));
  await waitFor(() => expect(save).toHaveBeenCalledWith(a.id, expect.objectContaining({ payload: expect.objectContaining({ now: 1, runId: a.id }) }), {}));
  const b = item();
  rerender(<CandidateExamItem item={b} />);
  expect(await screen.findByText(`training:${b.id}:0`)).toBeTruthy();
});

it('restores server evidence and written answer after reload without local storage', async () => {
  const a = item();
  a.vhfDraft = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [], answer: { reasoning: 'RSSI draft' } });
  render(<CandidateExamItem item={a} />);
  expect(await screen.findByText(`training:${a.id}:50`)).toBeTruthy();
  expect(screen.getByDisplayValue('RSSI draft')).toBeTruthy();
});

it('does not save a fresh state over a mismatched VHF draft or expose instructor controls', async () => {
  const a = item();
  a.vhfDraft = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [] });
  a.vhfDraft.revision += 1;
  render(<CandidateExamItem item={a} />);
  await screen.findByText(/Unable to load VHF/);
  fireEvent.click(screen.getByText('Lưu bài làm'));
  await screen.findByText(/Simulator chưa sẵn sàng/);
  expect(save).not.toHaveBeenCalled();
});

it('shows the assigned English task without sending the rubric', async () => {
  const a = item();
  render(<CandidateExamItem item={a} />);
  expect(screen.getByText(samples[2].descriptionEn)).toBeTruthy();
  expect(screen.queryByText(/Step guide|Hướng dẫn giải/)).toBeNull();
});

it('prefers the complete server answer over stale local text, including intentionally cleared fields', async () => {
  const a = item();
  const cached = { suspectedFault: 'obsolete', reasoning: 'old', remediation: 'old' };
  cacheCandidateAnswer(a.sessionId, a.id, cached);
  expect(readCandidateAnswer(a.sessionId, a.id)).toEqual(cached);
  a.vhfDraft = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [], answer: { reasoning: 'server', remediation: '' } });
  render(<CandidateExamItem item={a} />);
  await screen.findByText(`training:${a.id}:50`);
  expect(screen.getAllByRole('textbox').map(field => (field as HTMLTextAreaElement).value)).toEqual(['', 'server', '']);
});

it('keeps an answerless server draft empty on the first autosave despite stale local text', async () => {
  const a = item();
  cacheCandidateAnswer(a.sessionId, a.id, { suspectedFault: 'obsolete', reasoning: 'old', remediation: 'old' });
  a.vhfDraft = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [] });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  render(<CandidateExamItem item={a} />);
  await screen.findByText(`training:${a.id}:50`);
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  const answer = { suspectedFault: '', reasoning: '', remediation: '' };
  expect(save).toHaveBeenNthCalledWith(1, a.id, expect.objectContaining({ payload: expect.objectContaining({ now: 50, answer }) }), {});
  expect(screen.getAllByRole('textbox').map(field => (field as HTMLTextAreaElement).value)).toEqual(['', '', '']);
});

it.each([false, true])('tracks the acknowledged VHF answer through autosave, failed edits and submit (resumed: %s)', async resumed => {
  const a = item();
  const base = resumed ? { reasoning: 'server' } : {};
  if (resumed) {
    cacheCandidateAnswer(a.sessionId, a.id, { suspectedFault: '', reasoning: 'old tab', remediation: '' });
    a.vhfDraft = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [], answer: base });
  }
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  render(<CandidateExamItem item={a} />);
  fireEvent.click(await screen.findByText(`training:${a.id}:${resumed ? 50 : 0}`));
  const field = screen.getByLabelText('Căn cứ chẩn đoán');
  const edit = (value: string) => fireEvent.change(field, { target: { value } });
  const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  if (!resumed) edit('first');
  await tick();
  const first = { suspectedFault: '', reasoning: resumed ? 'server' : 'first', remediation: '' };
  const resultWith = (answer: typeof first) => expect.objectContaining({ payload: expect.objectContaining({ answer, events: [] }) });
  expect(save).toHaveBeenLastCalledWith(a.id, resultWith(first), base);
  edit('pending');
  save.mockResolvedValueOnce({ ok: false, message: 'Failed' });
  await tick();
  expect(screen.getByRole('alert')).toHaveTextContent('Failed');
  edit('corrected');
  await tick();
  const corrected = { ...first, reasoning: 'corrected' };
  expect(save).toHaveBeenLastCalledWith(a.id, resultWith(corrected), first);
  edit('');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    await act(async () => { fireEvent.click(screen.getByText('Nộp môn')); });
    expect(submit).toHaveBeenCalledWith(a.id, resultWith({ ...first, reasoning: '' }), corrected);
  } finally { confirm.mockRestore(); }
});

it('finishes with the saved VHF draft instead of re-uploading stale shared browser data', () => {
  const a = item();
  const session: CandidateScenarioExamSession = { ...a, id: a.sessionId, examId: crypto.randomUUID(), status: 'in_progress', submittedAt: null,
    subjects: [{ id: a.subjectId, moduleId: 'vhf', status: 'in_progress', sessionItemId: a.id, revision: a.revision,
      scenarioId: a.definition.id, scenarioName: a.scenarioName, startedAt: a.startedAt, submittedAt: null, position: 1 }] };
  const cached = buildCandidateScenarioExamResult(a, { runId: a.id, scenarioId: a.definition.id, now: 50, events: [] });
  cacheCandidateScenarioExamResult(session.id, cached);
  expect(readCandidateScenarioExamResult(session, session.subjects[0])).toEqual(cached);
  cacheCandidateAnswer(session.id, a.id, { suspectedFault: 'stale', reasoning: '', remediation: '' });
  expect(readCandidateScenarioExamResult(session, { ...session.subjects[0], hasSavedResult: true })).toBeNull();
});
