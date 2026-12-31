import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CdmWeb } from '@/modules/operations/vsat/CdmWeb';
import { initial, snapshot, transition, type Command, type Options } from '@/modules/operations/vsat/engine';

function station(options: Options = {}, writable = true, lang: 'en' | 'vi' = 'en') {
  let state = initial(options);
  state.access.cdm = writable ? 'control' : 'view';
  const send = vi.fn((cmd: Command) => { state = transition(state, cmd); });
  const open = vi.fn();
  const panel = () => (
    <CdmWeb state={state} view={snapshot(state)} lang={lang} writable={writable} disabled={false}
      send={send} open={open} select={vi.fn()} selected="cdm" />
  );
  const { rerender } = render(panel());
  return { send, open, read: () => state, refresh: () => rerender(panel()) };
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const field = (label: string) => screen.getByLabelText(label);
const change = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

// MN-CDM570A Rev. 1, PDF 175–176, 192–193 (Fig. 7-12).
it('isolates signed TST power edits from Tx/Rx drafts and drops unsubmitted edits on navigation', () => {
  const { send, read, refresh } = station();
  expect(button('Home')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('Admin')).toBeNull();
  click('Configuration');
  click('Modem');
  change('Carrier', 'false');
  change('Rx Frequency (MHz)', '1410');
  change('Tx Power Level (dBm)', '-41');
  expect(button('Config Power Level')).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('-40');
  change('Tx Power Level (dBm)', '-21');
  expect(send).not.toHaveBeenCalled();
  click('Config Power Level');
  refresh();
  expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'set', key: 'txPower', value: -21, source: 'web' });
  expect(read().stored.txPower).toBe(-20);
  expect(field('Carrier')).toHaveValue('false');
  click('Status');
  click('Configuration');
  expect(field('Carrier')).toHaveValue('true');
  expect(field('Rx Frequency (MHz)')).toHaveValue(1400);
  expect(field('Tx Power Level (dBm)')).toHaveValue(-21);
});

it('validates the full Transmit group and sends only changed values, not Rx or Interface', () => {
  const { read, refresh, send } = station();
  click('Configuration');
  change('Unit Interface Type', 'IP');
  change('Modulation Type', 'BPSK');
  change('Carrier', 'false');
  change('Tx Frequency (MHz)', '900');
  expect(button('Config Tx')).toBeDisabled();
  change('Tx Frequency (MHz)', '1200');
  change('Rx Frequency (MHz)', '1405');
  click('Config Tx');
  refresh();
  expect(send).toHaveBeenCalledTimes(2);
  expect(read().values).toMatchObject({ modulation: 'BPSK', carrier: false, interface: 'E1', rxFreq: 1400 });
  click('Config Rx');
  click('Submit');
  expect(read().values).toMatchObject({ interface: 'IP', rxFreq: 1405 });
});

it('places AUPC under Overhead, limits write access per scenario and keeps native labels in Vietnamese', () => {
  const { read } = station({ allowed: ['aupc'] }, true, 'vi');
  click('Configuration');
  expect(field('Carrier')).toBeDisabled();
  click('Overhead');
  change('AUPC', 'true');
  click('Submit');
  expect(read().values.aupc).toBe(true);
  click('LNB');
  expect(field('LNB DC Power')).toBeDisabled();
});

it('separates BUC access from CDM LNB control and persists the bias setting via TST Maintenance', () => {
  const { open, read, refresh } = station();
  click('Configuration');
  click('BUC');
  click('Open BUC');
  expect(open).toHaveBeenCalledWith('buc', 'buc');
  click('LNB');
  change('LNB voltage (V)', '18');
  change('LNB DC Power', 'false');
  click('Submit LNB Controls');
  refresh();
  expect(read().stored.lnbVoltage).toBe(13);
  expect(snapshot(read()).power.lnb).toBe(false);
  click('Maintenance');
  click('Save');
  click('Confirm');
  expect(read().stored).toMatchObject({ lnbPower: false, lnbVoltage: 18 });
  click('Switch path');
  click('Confirm');
  expect(snapshot(read()).backup.cdm).toBe(true);
});

it('shows scoped alarms, logs and statistics without granting view-only writes', () => {
  const { send } = station({ values: { carrier: false } }, false);
  click('Status');
  expect(button('Modem Status')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Carrier disabled')).toBeVisible();
  expect(screen.queryByRole('button', { name: /ACK/ })).toBeNull();
  click('System Logs');
  click('Modem');
  expect(screen.getByText('Events Log')).toBeVisible();
  click('Statistics');
  expect(screen.getByRole('img', { name: /Eb\/No/ })).toBeVisible();
  click('Configuration');
  expect(field('Tx Power Level (dBm)')).toBeDisabled();
  click('Maintenance');
  expect(button('Switch path')).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  [{ faults: { bucHot: true } }, 'Fault', '—'],
  [{ values: { mute: true } }, 'ON', '—'],
  [{ values: { attenuation: 8 } }, 'OFF', '32 dBm'],
] as const)('matches LPOD mute and RF on CDM BUC readback: %j', (options, mute, power) => {
  const { read } = station(options, false);
  click('Configuration');
  click('BUC');
  expect(snapshot(read()).tx).toBe(false);
  expect(screen.getByText('MUTE').nextElementSibling).toHaveTextContent(mute);
  expect(screen.getByText('BUC Output Power Level').nextElementSibling).toHaveTextContent(power);
});

it('shows the demod symptom without a guessed cause and separates stored events from commands', () => {
  const { send, refresh } = station({ values: { lnbPower: false } });
  click('Status');
  expect(screen.queryByText('No LNB power')).toBeNull();
  expect(screen.getByText('No receive lock')).toBeVisible();
  expect(screen.queryByRole('button', { name: /ACK|Clear ·/ })).toBeNull();
  for (const value of [true, false]) send({ type: 'set', source: 'front', key: 'lnbPower', value });
  refresh();
  click('System Logs');
  click('Modem');
  expect(screen.getAllByText(/Fault · Demod Lock/)).toHaveLength(2);
  expect(screen.getByText(/Clear · Demod Lock/)).toBeVisible();
  expect(screen.queryByText(/Apply ·/)).toBeNull();
});
