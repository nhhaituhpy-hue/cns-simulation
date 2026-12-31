import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { initial, snapshot, type Options } from '@/modules/operations/vsat/engine';
import { Rack } from '@/modules/operations/vsat/Rack';

afterEach(cleanup);
function bench(options: Options = {}) {
  const state = initial(options);
  return {
    state,
    view: snapshot(state),
    lang: 'en' as const,
    send: vi.fn(),
    select: vi.fn(),
    open: vi.fn(),
    disabled: false,
    selected: 'mp',
  };
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));

it('links the MP card and E1 jack separately and shows their actual path and flags', () => {
  const props = bench({ connections: { e1: false } });
  render(<Rack {...props} mode="rack" />);
  press(/I\/O 1 · E1/);
  expect(props.open).toHaveBeenCalledWith('mp', 'card');
  press(/E1 · LOS/);
  expect(props.open).toHaveBeenCalledWith('mp', 'e1');
  expect(screen.getByText('0 kbps')).toBeInTheDocument();
  expect(screen.getAllByText('Mô phỏng / Simulation').length).toBeGreaterThan(0);
});

it('separates router, LED indications, LAN, UPS and patch panel from SCPC equipment', () => {
  const p = bench({ chain: 'tdma' });
  const page = render(<Rack {...p} mode="rack" lang="vi" />);
  expect(screen.queryByText('MEGAPLEX-4100')).toBeNull();
  expect(screen.getByRole('img', { name: /SYSTEM: xanh · nhấp nháy/ })).toBeVisible();
  expect(screen.getByRole('img', { name: /LOCK: xanh/ })).toBeVisible();
  for (const [label, mode, key] of [
    [/CEL-230/, 'cel', 'cel'],
    [/LAN SWITCH/, 'diagram', 'switch'],
    [/UPS/, 'rear', 'power'],
    ['TST · PATCH', 'rear', 'lan'],
  ] as const) {
    press(label);
    expect(p.open).toHaveBeenLastCalledWith(mode, key);
  }
  const off = bench({ chain: 'tdma', connections: { celPower: false } });
  page.rerender(<Rack {...off} mode="rack" />);
  expect(screen.getByRole('img', { name: 'SYSTEM: off' })).toBeVisible();
  expect(screen.getByRole('img', { name: 'LOCK: off' })).toBeVisible();
});

import { transition } from '@/modules/operations/vsat/engine';

it('patches the active end and recovers Rx; keeps wiring changes out of locked runs', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="rear" />);
  press('Disconnect Rx · N ← LNB');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'connect', source: 'rear', key: 'ifRx', value: false });
  const state = transition(p.state, p.send.mock.lastCall![0]);
  expect(snapshot(state).lock).toBe(false);
  page.rerender(<Rack {...p} mode="rear" state={state} view={snapshot(state)} />);
  press('Connect Rx · N ← LNB');
  expect(snapshot(transition(state, p.send.mock.lastCall![0])).lock).toBe(true);
  page.rerender(<Rack {...p} mode="rear" disabled />);
  expect(button(/^Disconnect Rx/)).toBeDisabled();
  const tdma = bench({ chain: 'tdma', allowed: ['usb'] });
  page.rerender(<Rack {...tdma} mode="rear" lang="vi" />);
  expect(button(/^Rút LAN2/)).toBeDisabled();
  press(/^Rút CONSOLE/);
  expect(tdma.send).toHaveBeenLastCalledWith({ type: 'connect', source: 'rear', key: 'usb', value: false });
  expect(screen.queryByRole('button', { name: /IF swap|Đảo cáp/ })).toBeNull();
});

it('uses a real CDM keypad with two-line VFD, cancel then apply; modem access gates local control', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="cdm" />);
  const display = button(/VFD/);
  expect(display).toHaveTextContent('Comtech CDM-570AL Modem');
  display.focus();
  for (const key of ['Enter', 'Enter', 'ArrowRight', 'ArrowRight', 'Enter'])
    fireEvent.keyDown(display, { key });
  expect(display).toHaveTextContent('TX:');
  for (let i = 0; i < 4; i++) press('RIGHT');
  press('ENTER');
  press('UP');
  expect(display).toHaveTextContent('1200.0001');
  expect(p.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'set' }));
  press('CLEAR');
  press('ENTER');
  expect(display).toHaveTextContent('1200.0000');
  press('LEFT');
  press('UP');
  press('ENTER');
  expect(p.send).toHaveBeenCalledWith({ type: 'set', source: 'front', key: 'txFreq', value: 1200.001 });
  page.rerender(<Rack {...p} state={{ ...p.state, access: { cdm: 'control' } }} mode="cdm" />);
  expect(screen.getByRole('img', { name: 'REMOTE: amber' })).toBeVisible();
  press('ENTER');
  press('UP');
  press('ENTER');
  expect(p.send.mock.calls.filter(([cmd]) => cmd.type === 'set')).toHaveLength(1);
});

it('reads live demodulation, confirms save and cannot write until boot completes', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="cdm" />);
  press('Open menu');
  press('Monitor');
  press('Rx');
  expect(button(/VFD/)).toHaveTextContent(`Eb/No=${p.view.ebNo}`);
  expect(button(/VFD/)).toHaveTextContent(`RSL=${p.view.rxLevel}`);
  press('CLEAR');
  press('CLEAR');
  press('Save/Load');
  press('Save');
  expect(p.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'save' }));
  press('Confirm');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'save', key: 'cdm', source: 'front' });
  press('CLEAR');
  press('Util');
  press('Reset');
  press('ENTER');
  expect(p.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'reboot' }));
  press('Reset');
  press('RIGHT');
  press('ENTER');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'reboot', key: 'cdm', source: 'front' });
  const boot = transition(p.state, p.send.mock.lastCall![0]);
  page.rerender(<Rack {...p} mode="cdm" state={boot} view={snapshot(boot)} />);
  expect(button(/VFD/)).toHaveTextContent('Starting: 3 s');
  expect(button('ENTER')).toBeDisabled();
  const ready = transition(boot, { type: 'tick', source: 'system', ms: 3000 });
  page.rerender(<Rack {...p} mode="cdm" state={ready} view={snapshot(ready)} />);
  expect(button('ENTER')).toBeEnabled();
  expect(button(/VFD/)).toHaveTextContent('Firmware Version TST');
});

it('keeps MP supervision separate from its unmodified face; navigates TS with terminal keys and role timeout', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="mp" />);
  expect(screen.queryByRole('button', { name: /CDM-570AL VFD/ })).toBeNull();
  const terminal = screen.getByRole('region', { name: 'MP-4100 supervision terminal' });
  expect(button('2. Configuration')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Access level'), { target: { value: 'admin' } });
  for (const key of ['2', '2', '3', '1']) fireEvent.keyDown(terminal, { key });
  const ts = screen.getByRole('spinbutton', { name: 'Start TS' });
  fireEvent.change(ts, { target: { value: '32' } });
  expect(button('Apply')).toBeDisabled();
  fireEvent.change(ts, { target: { value: '2' } });
  expect(p.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'set' }));
  press('Apply');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'set', source: 'front', key: 'timeslot', value: 2 });
  press('2. Cross-connect');
  press('DOWN');
  press('ENTER');
  expect(p.send).toHaveBeenLastCalledWith({
    type: 'set',
    source: 'front',
    key: 'crossConnect',
    value: false,
  });
  fireEvent.keyDown(terminal, { key: '!' });
  press('2. Configuration');
  press('6. DB Tools');
  press('4. Update DB');
  press('Confirm');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'save', source: 'front', key: 'mp' });
  page.rerender(<Rack {...p} mode="mp" state={{ ...p.state, now: 180000 }} />);
  expect(screen.getByText('Session expired')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
});

it('clears MP ALARM with E1 sync even when the cross-connect still needs repair', () => {
  const p = bench({ connections: { e1: false }, values: { crossConnect: false } });
  const page = render(<Rack {...p} mode="mp" />);
  press('3. Monitoring');
  press('1. System');
  press('1. Active Alarms (ON)');
  expect(screen.getByRole('img', { name: 'ALARM: red · flashing' })).toBeVisible();
  const state = transition(p.state, { type: 'connect', key: 'e1', source: 'rear', value: true });
  const view = snapshot(state);
  expect(view.service).toBe(false);
  expect(view.alarms.map((a) => a.id)).toContain('cross-connect');
  page.rerender(<Rack {...p} mode="mp" state={state} view={view} />);
  expect(screen.getByText('No alarms')).toBeVisible();
  expect(screen.getByRole('img', { name: 'ALARM: off' })).toBeVisible();
});

it('keeps RADview ACK out of MP monitoring while retaining history after recovery', () => {
  const p = bench({ connections: { e1: false } });
  const page = render(<Rack {...p} mode="mp" />);
  expect(screen.getByRole('img', { name: 'ALARM: red · flashing' })).toBeVisible();
  press('3. Monitoring');
  press('1. System');
  press('1. Active Alarms (ON)');
  expect(screen.queryByRole('button', { name: /^Acknowledge/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Access level'), { target: { value: 'tech' } });
  press('3. Monitoring');
  press('1. System');
  press('1. Active Alarms (ON)');
  expect(screen.queryByRole('button', { name: /^Acknowledge/ })).toBeNull();
  const healthy = transition(p.state, { type: 'connect', key: 'e1', source: 'rear', value: true });
  page.rerender(<Rack {...p} mode="mp" state={healthy} view={snapshot(healthy)} />);
  press('CLEAR');
  press('4. History Alarms');
  press(/^Clear/);
  expect(transition(healthy, p.send.mock.lastCall![0]).history.some((a) => a.unit === 'e1')).toBe(false);
});

it('lets the external selector recover a dead main unit despite loss of automatic transfer', () => {
  const p = bench({ faults: { cdmMain: true, failover: true }, allowed: ['switch'] });
  expect(p.view.power.cdm).toBe(false);
  const page = render(<Rack {...p} mode="cdm" />);
  expect(screen.getByRole('img', { name: 'UNIT STATUS: red' })).toBeVisible();
  press('CDM · Switch to B');
  expect(p.send).toHaveBeenLastCalledWith({ source: 'front', type: 'switch', key: 'cdm' });
  const healthy = transition(p.state, p.send.mock.lastCall![0]);
  expect(snapshot(healthy).service).toBe(true);
  page.rerender(<Rack {...p} mode="cdm" state={healthy} view={snapshot(healthy)} />);
  expect(button('CDM · Switch to A')).toBeEnabled();
  const off = bench({ connections: { cdmPower: false } });
  page.rerender(<Rack {...off} mode="cdm" />);
  expect(button('CDM · Switch to B')).toBeDisabled();
});

it('exposes RF warning before a carrier edit, rejects out-of-range level and shows the shared running value', () => {
  const p = bench({ values: { maintenance: true, carrier: false } });
  const page = render(<Rack {...p} mode="cdm" />);
  press('Open menu');
  press('Config');
  press('Tx');
  press('On/Off');
  press('UP');
  expect(screen.getByRole('alert')).toHaveTextContent(/Maintenance/);
  press('Cancel');
  press('Pwr');
  const field = screen.getByRole('spinbutton');
  fireEvent.change(field, { target: { value: '2' } });
  expect(button('Apply')).toBeDisabled();
  press('Cancel');
  const updated = transition(p.state, { type: 'set', source: 'diagram', key: 'txPower', value: -21.5 });
  page.rerender(<Rack {...p} state={updated} view={snapshot(updated)} mode="cdm" />);
  press('Pwr');
  expect(button(/VFD/)).toHaveTextContent('-21.5 dBm');
  expect(screen.getByText(/Running: -21.5/)).toHaveTextContent('Stored: -20');
});

it('makes physical patch sockets individually addressable and mirrors unplugged cables', () => {
  const p = bench({ connections: { ifTx: false } });
  render(<Rack {...p} mode="rack" />);
  const jack = button('PATCH · Tx · Disconnected');
  fireEvent.click(jack);
  expect(p.open).toHaveBeenLastCalledWith('rear', 'ifTx');
  expect(button('PATCH · Rx · Connected')).toBeVisible();
});

it('keeps PS lamps lit while the MP terminal shows decompression and then resets local access', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="mp" />);
  fireEvent.change(screen.getByLabelText('Access level'), { target: { value: 'admin' } });
  press('2. Configuration');
  press('2. System');
  press('10. Reset Device');
  press('Confirm');
  const boot = transition(p.state, p.send.mock.lastCall![0]);
  page.rerender(<Rack {...p} mode="mp" state={boot} view={snapshot(boot)} />);
  expect(screen.getByText(/Decompressing to RAM/)).toBeVisible();
  expect(screen.getByRole('img', { name: 'A: green' })).toBeVisible();
  const running = transition(boot, { type: 'tick', source: 'system', ms: 3000 });
  page.rerender(<Rack {...p} mode="mp" state={running} view={snapshot(running)} />);
  expect(screen.getByLabelText('Access level')).toHaveValue('monitor');
});

it('follows RAD Monitoring > System > 4 History Alarms and 5 Timing and restores by DB Tools', () => {
  const p = bench();
  render(<Rack {...p} mode="mp" />);
  press('3. Monitoring');
  press('1. System');
  expect(button('4. History Alarms')).toBeVisible();
  press('5. Timing');
  expect(screen.getAllByText(/Clock: Internal/).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Access level'), { target: { value: 'admin' } });
  press('2. Configuration');
  press('6. DB Tools');
  press('1. Load DB');
  press('Confirm');
  expect(p.send).toHaveBeenLastCalledWith({ type: 'restore', source: 'front', key: 'mp' });
});

it('walks All sequentially, exits on CLEAR and applies the typed modulation only on ENTER', () => {
  const p = bench();
  render(<Rack {...p} mode="cdm" />);
  press('Open menu');
  press('Config');
  press('All');
  expect(button(/VFD/)).toHaveTextContent('Modulation');
  press('RIGHT');
  press('ENTER');
  expect(p.send).toHaveBeenCalledWith({ type: 'set', key: 'modulation', source: 'front', value: 'OQPSK' });
  expect(button(/VFD/)).toHaveTextContent('FEC rate');
  press('CLEAR');
  expect(button(/VFD/)).toHaveTextContent('CONFIG:');
});

it('keeps STORED EVENT lit through LNB recovery and recurrence while UNIT STATUS tracks lock', () => {
  const p = bench();
  const page = render(<Rack {...p} mode="cdm" />);
  expect(screen.getByRole('img', { name: 'STORED EVENT: off' })).toBeVisible();
  let state = p.state;
  for (const value of [false, true, false]) {
    state = transition(state, { type: 'set', key: 'lnbPower', value, source: 'front' });
    page.rerender(<Rack {...p} mode="cdm" state={state} view={snapshot(state)} />);
    expect(screen.getByRole('img', { name: `UNIT STATUS: ${value ? 'green' : 'amber'}` })).toBeVisible();
    expect(screen.getByRole('img', { name: 'STORED EVENT: amber' })).toBeVisible();
  }
  expect(state.cdmLog.map((row) => row.kind)).toEqual(['Fault', 'Clear', 'Fault']);
  state = transition(state, { type: 'connect', key: 'cdmPower', value: false, source: 'rear' });
  page.rerender(<Rack {...p} mode="cdm" state={state} view={snapshot(state)} />);
  expect(screen.getByRole('img', { name: 'STORED EVENT: off' })).toBeVisible();
});

it('keeps the CDM VFD and its event menu independent of RADview', () => {
  const p = bench({ values: { lnbPower: false } });
  const page = render(<Rack {...p} mode="cdm" />);
  press('ENTER');
  press('Monitor');
  press('Alarms');
  expect(button(/VFD/)).toHaveTextContent('No receive lock');
  expect(screen.queryByRole('button', { name: /Acknowledge|No LNB power/ })).toBeNull();
  press('CLEAR');
  press('Event');
  expect(button(/VFD/)).toHaveTextContent('Fault · Demod Lock');
  let state = p.state;
  for (const value of [true, false]) state = transition(state, { type: 'set', key: 'lnbPower', value, source: 'front' });
  page.rerender(<Rack {...p} mode="cdm" state={state} view={snapshot(state)} />);
  press('UP');
  expect(button(/VFD/)).toHaveTextContent('Clear · Demod Lock');
  press('UP');
  expect(button(/VFD/)).toHaveTextContent('Fault · Demod Lock');
  expect(p.send.mock.calls.map(([cmd]) => cmd.type)).toEqual(['inspect', 'inspect']);
});
