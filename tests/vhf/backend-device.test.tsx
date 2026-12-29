import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CandidateExamItem } from '@/components/scenario-exams/candidate-exam-item';
import { samples, scenarioBrief, type VhfScenarioDefinition } from '@/modules/operations/vhf/scenario';
import type { CandidateScenarioExamItem, CandidateScenarioExamResult } from '@/lib/scenario-exams/types';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';

const save = vi.hoisted(() => vi.fn<(id: string, result: CandidateScenarioExamResult) => Promise<{ ok: boolean; message: string }>>());
vi.mock('@/lib/scenario-exams/actions', () => ({ saveScenarioExamItemAction: save, submitScenarioExamItemAction: vi.fn(), expireScenarioExamSessionAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each([false, true])('uses real candidate MDT and server evaluation before and after restoring a draft (restricted: %s)', async restricted => {
  save.mockResolvedValue({ ok: true, message: 'Saved' });
  const def: VhfScenarioDefinition = restricted ? { ...samples[2], allowedPanels: ['mdt'] } : samples[2];
  const item: CandidateScenarioExamItem = { id: crypto.randomUUID(), moduleId: 'vhf', sessionId: crypto.randomUUID(), subjectId: crypto.randomUUID(),
    examName: 'Exam', candidateName: 'Candidate', candidateUnit: 'TST', scenarioName: def.name, revision: 3,
    definition: scenarioBrief(def), startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 600000).toISOString() };
  const open = async () => {
    await screen.findByRole('region', { name: 'Jotron TR7750' }, { timeout: 4000 });
    expect(screen.queryByText(/Điều kiện mô phỏng|Hướng dẫn giải|SOLVED/)).toBeNull();
    if (restricted) {
      expect(screen.getByRole('button', { name: 'MDT' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('button', { name: /Mặt trước|Mặt sau|Sơ đồ khối|^RCMS$|^RRC$|^VCS$/ })).toBeNull();
      expect(document.querySelector('[data-zoom]')).toBeNull();
    }
    for (const name of ['EN', 'MDT', /^RX · RA-7203/]) fireEvent.click(screen.getByRole('button', { name }));
    return screen.getByLabelText('RSSI SQ level (dBµV)');
  };
  const first = render(<CandidateExamItem item={item} />);
  const field = await open();
  expect(field).toHaveValue(35);
  fireEvent.change(field, { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
  fireEvent.click(screen.getByText('Lưu bài làm'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const [, draft] = save.mock.calls[0];
  expect(evaluateScenarioExamResult('vhf', def, draft.payload)).toMatchObject({ status: 'SOLVED', score: 100 });
  expect(JSON.stringify(draft)).not.toMatch(/"pin"|"steps"|"faults"|"score"/i);
  first.unmount();
  localStorage.clear();
  render(<CandidateExamItem item={{ ...item, vhfDraft: draft }} />);
  expect(await open()).toHaveValue(10);
});
