import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { initial, snapshot, transition, type Command } from '@/modules/operations/vsat/engine';
import { MibBrowser } from '@/modules/operations/vsat/MibBrowser';

afterEach(cleanup);
function mount(unit: 'buc' | 'cdm', role = 'view', allowed?: string[]) {
  let state = initial({ allowed, faults: { bucHot: true } });
  state.access[unit] = role;
  const send = vi.fn((command: Command) => {
    state = transition(state, command);
    ui.rerender(<MibBrowser {...props()} />);
  });
  const props = () => ({
    unit, state, send, view: snapshot(state), writable: role === 'control', disabled: false,
    open: vi.fn(), select: vi.fn(), selected: '', lang: 'en' as const,
  });
  const ui = render(<MibBrowser {...props()} />);
  return { send, props, ...ui, browser: within(screen.getByRole('region', { name: 'MIB Browser' })) };
}

for (const [unit, key, other] of [['buc', 'temperature', 'ebNo'], ['cdm', 'ebNo', 'temperature']] as const) {
  it(`${unit}: GET inspects only a selected measurement, not a command line`, () => {
    const { send, props, browser } = mount(unit, 'view', []);
    expect(browser.queryByRole('textbox')).toBeNull();
    expect(browser.queryByText(`TST.${other}`)).toBeNull();
    fireEvent.click(browser.getByRole('radio', { name: `TST.${key}` }));
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(browser.getByRole('button', { name: 'GET' }));
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'inspect', key, source: 'snmp' });
    expect(props().state.events.at(-1)?.accepted).toBe(true);
    expect(browser.getByRole('log')).toHaveTextContent(`GET TST.${key} = ${props().view[key]}`);
    expect(browser.queryByRole('button', { name: 'SET' })).toBeNull();
  });
}

it('lists all manual v2 notifications without turning them into variables', () => {
  const { send, browser, rerender, props } = mount('buc', 'control');
  expect(browser.queryByText('sysDescr.0')).toBeNull();
  for (const [unit, name, oid, count] of [
    ['buc', 'lpodTemperatureStatus', '1.3.6.1.4.1.6247.48.1.3.1.15', 25],
    ['cdm', 'cdm570aRxTrafficAlarm', '1.3.6.1.4.1.6247.85.1.3.1.3', 7],
  ] as const) {
    props().state.access[unit] = 'control';
    rerender(<MibBrowser {...props()} unit={unit} />);
    const root = within(screen.getByRole('region', { name: 'MIB Browser' }));
    const group = root.getByRole('group', { name: 'SNMPv2 notifications' });
    expect(within(group).getAllByRole('radio')).toHaveLength(count);
    fireEvent.click(within(group).getByText(name));
    expect(root.getByText(oid)).toBeVisible();
    expect(root.queryByRole('button', { name: /GET|SET/ })).toBeNull();
    expect(root.queryByRole('textbox')).toBeNull();
    expect(send).not.toHaveBeenCalled();
  }
});

it('limits the RFC 1213 sysDescr instance to the CDM agent and labels the simulated value', () => {
  const { send, browser } = mount('cdm', 'control');
  fireEvent.click(browser.getByText('sysDescr.0'));
  expect(browser.getByText('1.3.6.1.2.1.1.1.0')).toBeVisible();
  expect(browser.queryByRole('button', { name: 'SET' })).toBeNull();
  fireEvent.click(browser.getByRole('button', { name: 'GET' }));
  expect(send).not.toHaveBeenCalled();
  expect(browser.getByRole('log')).toHaveTextContent('GET sysDescr.0 = CDM-570AL TST');
});

it('uses the engine bounds, scoped permission and typed SET; GET samples again after a write', () => {
  const { send, browser, props, rerender } = mount('buc', 'control', ['attenuation']);
  for (const key of ['gain', 'firmware', 'maintenance', 'carrier']) {
    expect(browser.queryByText(`TST.${key}`)).toBeNull();
  }
  fireEvent.click(browser.getByRole('radio', { name: 'TST.mute' }));
  expect(browser.getByRole('button', { name: 'SET' })).toBeDisabled();
  fireEvent.click(browser.getByRole('radio', { name: 'TST.attenuation' }));
  const set = browser.getByRole('button', { name: 'SET' });
  const input = browser.getByRole('spinbutton');
  for (const value of ['-1', '20.25', '0.1', '', 'SET 1']) {
    fireEvent.change(input, { target: { value } });
    expect(set).toBeDisabled();
  }
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '1.25' } });
  fireEvent.click(set);
  expect(send).toHaveBeenCalledExactlyOnceWith({ source: 'snmp', key: 'attenuation', type: 'set', value: 1.25 });
  rerender(<MibBrowser {...props()} />);
  fireEvent.click(browser.getByRole('button', { name: 'GET' }));
  expect(browser.getByRole('log')).toHaveTextContent('GET TST.attenuation = 1.25 dB');
  expect(browser.getByRole('log')).toHaveTextContent('SET TST.attenuation');
  expect(browser.queryByText(/1\.3\.6\.1\.4\.1\.6247\./)).toBeNull();
});

for (const [unit, key] of [['buc', 'amp'], ['buc', 'mute'], ['cdm', 'carrier']] as const) {
  it(`guards ${key} across permission, session, locale and run changes`, () => {
    const { send, browser, props, rerender } = mount(unit, 'control');
    fireEvent.click(browser.getByRole('radio', { name: `TST.${key}` }));
    const value = !props().state.values[key];
    fireEvent.change(browser.getByRole('combobox'), { target: { value: value ? 'ON' : 'OFF' } });
    fireEvent.click(browser.getByRole('button', { name: 'SET' }));
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'set', source: 'snmp', key, value });
    rerender(<MibBrowser {...props()} lang="vi" writable={false} />);
    expect(browser.getByRole('log', { name: 'Lịch sử' })).toHaveTextContent(`SET TST.${key}`);
    expect(browser.getByRole('button', { name: 'SET' })).toBeDisabled();
    rerender(<MibBrowser {...props()} disabled />);
    expect(browser.getByRole('button', { name: 'GET' })).toBeDisabled();
    props().state.access[unit] = 'view';
    rerender(<MibBrowser {...props()} />);
    expect(screen.getByRole('log')).not.toHaveTextContent('SET');
    fireEvent.click(screen.getByRole('radio', { name: `TST.${key}` }));
    expect(screen.getByRole('button', { name: 'SET' })).toBeDisabled();
    props().state.access[unit] = 'off';
    rerender(<MibBrowser {...props()} />);
    expect(screen.queryByRole('region', { name: 'MIB Browser' })).toBeNull();
  });
}

it('keeps keyboard state in one radio group, bounds history, and clears it for another run', async () => {
  const { browser, props, rerender, send } = mount('buc');
  const user = userEvent.setup();
  await user.tab();
  expect(browser.getByRole('radio', { name: 'TST.current' })).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(browser.getByRole('radio', { name: 'TST.temperature' })).toBeChecked();
  expect(send).not.toHaveBeenCalled();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(browser.getByRole('log')).toHaveTextContent('GET TST.temperature = 98 °C');
  const get = browser.getByRole('button', { name: 'GET' });
  for (let i = 0; i < 13; i++) fireEvent.click(get);
  expect(browser.getByRole('log').children).toHaveLength(12);
  props().state.runId = 'other';
  rerender(<MibBrowser {...props()} />);
  expect(screen.getByRole('log')).not.toHaveTextContent('GET');
  props().state.faults.snmp = true;
  rerender(<MibBrowser {...props()} />);
  expect(screen.queryByRole('region', { name: 'MIB Browser' })).toBeNull();
});

it('does not coerce a missing or forged option to an OFF command', () => {
  const { browser, send } = mount('buc', 'control');
  fireEvent.click(browser.getByRole('radio', { name: 'TST.amp' }));
  fireEvent.change(browser.getByRole('combobox'), { target: { value: 'SET amp OFF' } });
  fireEvent.click(browser.getByRole('button', { name: 'SET' }));
  expect(send).not.toHaveBeenCalled();
});


it('locks GET and SET when the scenario cannot record another event', () => {
  const { browser, props, rerender, send } = mount('buc', 'control');
  rerender(<MibBrowser {...props()} remainingEvents={0} />);
  fireEvent.click(browser.getByRole('radio', { name: 'TST.mute' }));
  for (const name of ['GET', 'SET']) {
    const button = browser.getByRole('button', { name });
    expect(button).toBeDisabled();
    fireEvent.click(button);
  }
  expect(send).not.toHaveBeenCalled();
});

it.each(['GET', 'SET'])('does not acknowledge dropped %s, even after an identical later event', (name) => {
  const { browser, props, rerender, send } = mount('buc', 'control');
  fireEvent.click(browser.getByRole('radio', { name: 'TST.amp' }));
  fireEvent.change(browser.getByRole('combobox'), { target: { value: 'OFF' } });
  send.mockImplementationOnce(() => {});
  fireEvent.click(browser.getByRole('button', { name }));
  expect(send).toHaveBeenCalledTimes(1);
  const log = browser.getByRole('log');
  expect(log).toHaveTextContent('No response');
  expect(log).not.toHaveTextContent(/GET TST.amp =|SET TST.amp ←/);
  const state = transition(props().state, send.mock.calls[0][0]);
  expect(state.events.at(-1)?.accepted).toBe(true);
  rerender(<MibBrowser {...props()} state={state} view={snapshot(state)} />);
  expect(log).toHaveTextContent('No response');
  expect(log).not.toHaveTextContent(/GET TST.amp =|SET TST.amp ←/);
});

it('reports an actual engine rejection instead of the requested SET value', () => {
  const { browser, props, rerender, send } = mount('buc', 'control');
  fireEvent.click(browser.getByRole('radio', { name: 'TST.amp' }));
  fireEvent.change(browser.getByRole('combobox'), { target: { value: 'OFF' } });
  send.mockImplementationOnce((cmd) => {
    const state = transition({ ...props().state, allowed: [] }, cmd);
    expect(state.events.at(-1)?.accepted).toBe(false);
    rerender(<MibBrowser {...props()} state={state} view={snapshot(state)} />);
  });
  fireEvent.click(browser.getByRole('button', { name: 'SET' }));
  expect(browser.getByRole('log')).toHaveTextContent('Operation not permitted');
  expect(browser.getByRole('log')).not.toHaveTextContent('SET TST.amp ←');
});

it('distinguishes LPOD software mute from hardware protection during a fault', () => {
  const { browser } = mount('buc', 'control');
  fireEvent.click(browser.getByRole('radio', { name: 'TST.mute' }));
  fireEvent.click(browser.getByRole('button', { name: 'GET' }));
  expect(browser.getByRole('log')).toHaveTextContent('Software mute OFF · Hardware mute ON');
  fireEvent.change(browser.getByRole('combobox'), { target: { value: 'ON' } });
  fireEvent.click(browser.getByRole('button', { name: 'SET' }));
  fireEvent.click(browser.getByRole('button', { name: 'GET' }));
  expect(browser.getByRole('log')).toHaveTextContent('Software mute ON · Hardware mute ON');
});
