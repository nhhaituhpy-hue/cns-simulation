import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePracticeSubmission } from '@/components/scenario/attempt-feedback-client';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('binds VSAT submissions to the current run and retries an ambiguous outcome unchanged', async () => {
  const runId = crypto.randomUUID();
  const membership = crypto.randomUUID();
  const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(Response.json({ submissionId: 'submitted' }));
  let now = 20;
  const hook = renderHook(() => usePracticeSubmission({ moduleId: 'vsat', scenarioId: 'test',
    attemptKey: runId, libraryMembershipId: membership, getPayload: () => ({ runId, now, scenarioId: 'test', events: [] }) }));
  await act(async () => { await hook.result.current.submit(); });
  now = 30;
  await act(async () => { await hook.result.current.submit(); });
  expect(hook.result.current.submissionId).toBe('submitted');
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [, init] of fetcher.mock.calls) {
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe(runId);
    expect(JSON.parse(String(init?.body))).toMatchObject({ libraryMembershipId: membership, payload: { runId, now: 20 } });
  }
});
