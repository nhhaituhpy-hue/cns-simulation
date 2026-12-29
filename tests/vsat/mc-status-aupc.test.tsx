import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { initial, snapshot, transition, type Command } from '@/modules/operations/vsat/engine';
import { Configuration } from '@/modules/operations/vsat/RemoteConfiguration';

function controls(aupc: boolean) {
  const state = initial({ values: { aupc } });
  state.access.nms = state.access.cdm = 'control';
  return state;
}

it.each(['nms', 'web', 'telnet', 'snmp'] as const)('rejects manual level on %s only while AUPC is active', (source) => {
  const state = controls(true);
  const command = { type: 'set', source, key: 'txPower', value: -22 } as const;
  const blocked = transition(state, command);
  expect(blocked.events.at(-1)).toMatchObject({ command, accepted: false, reason: 'denied' });
  expect(blocked.values).toEqual(state.values);
  expect(blocked.feedbackAt).toBe(state.feedbackAt);
  const manual = transition(blocked, { type: 'set', source, key: 'aupc', value: false });
  const written = transition(manual, command);
  expect(written.events.at(-1)).toMatchObject({ command, accepted: true, before: -20, after: -22 });
  expect(written.values.txPower).toBe(-22);
});

it('preserves legacy front-panel level replay under AUPC', () => {
  const state = transition(controls(true), { type: 'set', source: 'front', key: 'txPower', value: -22 });
  expect(state.events.at(-1)?.accepted).toBe(true);
  expect(state.values.txPower).toBe(-22);
});

function radview(aupc: boolean) {
  let state = controls(aupc);
  const send = vi.fn((command: Command) => { state = transition(state, command); });
  const panel = () => (
    <Configuration state={state} view={snapshot(state)} lang="en" send={send} selected="cdm"
      open={vi.fn()} select={vi.fn()} disabled={false} />
  );
  const { rerender } = render(panel());
  return {
    send,
    read: () => state,
    refresh: () => rerender(panel()),
    enableViaWeb: () => {
      state = transition(state, { type: 'set', key: 'aupc', value: true, source: 'web' });
      rerender(panel());
    },
  };
}
const level = () => screen.getByLabelText('Tx level (dBm)');
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('locks only manual power in RADview until the operator disables AUPC', () => {
  const { read, refresh } = radview(true);
  expect(level()).toBeDisabled();
  fireEvent.change(screen.getByLabelText('AUPC'), { target: { value: 'false' } });
  click('Apply');
  click('Confirm');
  refresh();
  expect(level()).toBeEnabled();
  fireEvent.change(level(), { target: { value: '-22' } });
  click('Apply');
  click('Confirm');
  refresh();
  expect(read().values).toMatchObject({ aupc: false, txPower: -22 });
  expect(level()).toHaveValue(-22);
});

it('blocks pending RADview confirmation if CDM Web enables AUPC mid-edit', () => {
  const { enableViaWeb, send } = radview(false);
  fireEvent.change(level(), { target: { value: '-22' } });
  click('Apply');
  enableViaWeb();
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  click('Confirm');
  click('Cancel action');
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});
