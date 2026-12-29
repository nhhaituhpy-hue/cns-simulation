import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { initial, snapshot, transition, type State } from '@/modules/operations/vsat/engine';
import type { PanelProps } from '@/modules/operations/vsat/panel';
import { Remote } from '@/modules/operations/vsat/Remote';

function station(state: State, overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    state,
    view: snapshot(state),
    lang: 'en',
    send: vi.fn(),
    select: vi.fn(),
    open: vi.fn(),
    selected: '',
    disabled: false,
    ...overrides,
  };
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('gates site setup, separates drafts from the live CEL and resets drafts when access changes', () => {
  const state = initial({ chain: 'tdma' });
  const props = station(state);
  const page = (role: string) => (
    <Remote {...props} mode="cel" state={{ ...state, access: { ...state.access, cel: role } }} />
  );
  const { rerender } = render(page('off'));
  expect(screen.queryByText('Site setup')).toBeNull();
  click('View only');
  expect(props.send).toHaveBeenCalledWith({ type: 'access', source: 'web', key: 'cel', value: 'view' });
  rerender(page('view'));
  click('Site setup');
  expect(screen.getByLabelText('IP address')).toBeDisabled();
  rerender(page('control'));
  change('IP address', '192.0.2.17');
  expect(state.values.ip).toBe('192.0.2.10');
  click('Cancel');
  expect(screen.getByLabelText('IP address')).toHaveValue('192.0.2.10');
  change('IP address', '192.0.2.17');
  click('Apply');
  expect(props.send).toHaveBeenLastCalledWith({ type: 'set', key: 'ip', value: '192.0.2.17', source: 'web' });
  rerender(page('view'));
  expect(screen.getByLabelText('IP address')).toHaveValue('192.0.2.10');
});

it('exposes routing, timing, QoS, pointing and measurements only for the active TDM/TDMA chain', () => {
  const state = initial({ chain: 'tdma', allowed: ['profile', 'vlan', 'elevation'] });
  state.access.cel = 'control';
  const props = station(state);
  const { rerender } = render(<Remote {...props} mode="cel" />);
  expect(screen.getByText('RX1 / RX2')).toBeVisible();
  click('Profiles');
  change('Profile', 'Mesh');
  click('Apply');
  expect(props.send).toHaveBeenLastCalledWith({ source: 'web', type: 'set', key: 'profile', value: 'Mesh' });
  expect(screen.getByLabelText(/Outroute/)).toBeDisabled();
  click('Timing / TLC');
  for (const label of ['TDMA timing', 'TLC', 'ACM', 'Modulator'])
    expect(screen.getByLabelText(label)).toBeDisabled();
  click('IP routing / VLAN');
  change('VLAN', '121');
  click('Apply');
  expect(props.send).toHaveBeenLastCalledWith({ source: 'web', type: 'set', key: 'vlan', value: 121 });
  click('QoS');
  expect(screen.getByLabelText(/CIR/)).toBeDisabled();
  expect(screen.getByLabelText(/MIR/)).toBeDisabled();
  click('Statistics');
  expect(screen.getByRole('img', { name: /Throughput/ })).toBeVisible();
  click('Pointing');
  expect(screen.getByText('C/N')).toBeVisible();
  expect(screen.getByText('Eb/No')).toBeVisible();
  expect(screen.getByLabelText(/Elevation/)).toBeEnabled();
  rerender(<Remote {...station(initial())} mode="cel" />);
  expect(screen.queryByRole('button', { name: 'Control' })).toBeNull();
});

it('edits CDM power and BUC attenuation/firmware through distinct sessions; confirms reboot and supports cancellation', () => {
  const state = initial();
  state.access.cdm = 'control';
  const props = station(state);
  const { rerender } = render(<Remote {...props} mode="modem" />);
  click('Configuration');
  click('Modem');
  change('Tx Power Level (dBm)', '-21');
  click('Config Power Level');
  expect(props.send).toHaveBeenLastCalledWith({ source: 'web', type: 'set', key: 'txPower', value: -21 });
  rerender(<Remote {...props} mode="buc" />);
  expect(screen.queryByText('Amplifier')).toBeNull();
  const active = { ...state, access: { ...state.access, buc: 'control' } };
  rerender(<Remote {...props} state={active} mode="buc" />);
  click('Config');
  click('Amplifier');
  change('Attenuation (dB)', '1.25');
  click('Change Configuration');
  expect(props.send).toHaveBeenLastCalledWith({
    source: 'web',
    type: 'set',
    key: 'attenuation',
    value: 1.25,
  });
  click('Utility');
  change('Firmware bank', 'TST-B');
  click('Apply');
  expect(props.send).toHaveBeenLastCalledWith({
    source: 'web',
    type: 'set',
    key: 'firmware',
    value: 'TST-B',
  });
  click('Reboot');
  expect(props.send).toHaveBeenCalledTimes(3);
  click('Cancel action');
  click('Reboot');
  click('Confirm');
  expect(props.send).toHaveBeenLastCalledWith({ source: 'web', type: 'reboot', key: 'buc' });
});

it('uses a local protocol independently from HTTP, rejects malformed lines and prevents writes in a read-only session', () => {
  const state = initial();
  state.access.buc = 'view';
  const props = station(state);
  const view = {
    ...props.view,
    management: { ...props.view.management, web: false, snmp: true, telnet: true },
  };
  const { rerender } = render(<Remote {...props} mode="buc" view={view} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Management unavailable');
  click('SNMP');
  expect(screen.getByRole('region', { name: 'MIB Browser' })).toBeVisible();
  expect(screen.queryByLabelText('Command')).toBeNull();
  click('Telnet');
  expect(screen.queryByLabelText('Command')).toBeNull();
  expect(props.send).not.toHaveBeenCalled();
  const active = { ...state, access: { ...state.access, buc: 'control' } };
  rerender(<Remote {...props} state={active} view={view} mode="buc" />);
  const run = (line: string) => {
    change('Command', line);
    fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter' });
  };
  run('<1/MUT=1;pwd');
  expect(props.send).not.toHaveBeenCalled();
  run('<1/MUT=1');
  expect(props.send).toHaveBeenLastCalledWith({ type: 'set', source: 'telnet', key: 'mute', value: true });
  run('<1/RBT=1');
  expect(props.send).toHaveBeenCalledTimes(1);
  click('Confirm');
  expect(props.send).toHaveBeenLastCalledWith({ type: 'reboot', source: 'telnet', key: 'buc' });
  rerender(
    <Remote
      {...props}
      state={active}
      view={{ ...view, management: { ...view.management, telnet: false } }}
      mode="buc"
    />,
  );
  expect(screen.queryByLabelText('Command')).toBeNull();
});

it.each(['scpc', 'tdma'] as const)(
  'shows the %s station tree and linked path, polling and object navigation',
  (chain) => {
    const state = initial({ chain });
    state.access.nms = 'view';
    const props = station(state);
    const { rerender } = render(<Remote {...props} mode="nms" />);
    expect(screen.getByText(chain === 'scpc' ? 'RADview EMS' : 'E-NMS')).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Station tree' })).toBeVisible();
    const unit = chain === 'scpc' ? 'mp' : 'cel';
    const other = chain === 'scpc' ? 'CEL-230' : 'MP4100';
    expect(screen.queryByText(other)).toBeNull();
    click(chain === 'scpc' ? 'Tree · MP4100' : 'Tree · CEL-230');
    expect(props.select).toHaveBeenCalledWith(unit);
    click('TX · BUC · LPOD');
    expect(props.select).toHaveBeenCalledWith('buc');
    click('Performance');
    expect(screen.getByRole('img', { name: /Eb\/No/ })).toBeVisible();
    rerender(
      <Remote
        {...props}
        mode="nms"
        view={{ ...props.view, management: { ...props.view.management, snmp: false } }}
      />,
    );
    expect(screen.getByText(/Polling interrupted/)).toBeVisible();
    expect(screen.queryByRole('img', { name: /Eb\/No/ })).toBeNull();
    if (chain === 'scpc') expect(screen.getByRole('img', { name: 'RAD' })).toBeVisible();
    expect(snapshot(state).lock).toBe(true);
  },
);

it('keeps active E1 faults visible after ACK and CLR, locates the object and only clears retained indications after repair', () => {
  let state = initial({ connections: { e1: false } });
  const open = vi.fn();
  const panel = () => (
    <Remote
      {...station(state, {
        open,
        send: (command) => {
          state = transition(state, command);
        },
      })}
      mode="nms"
    />
  );
  const { rerender } = render(panel());
  const press = (name: string | RegExp) => {
    click(name);
    rerender(panel());
  };
  press('View only');
  press('Alarms');
  expect(button(/ACK · E1 loss of sync/)).toBeDisabled();
  press('E1 loss of sync');
  expect(open).toHaveBeenCalledWith('diagram', 'e1');
  press('Control');
  press('ACK · E1 loss of sync');
  expect(snapshot(state).alarms.find((a) => a.id === 'e1-loss')?.ack).toBe(true);
  press('Clear · E1 loss of sync');
  expect(state.events.at(-1)?.reason).toBe('active');
  expect(snapshot(state).service).toBe(false);
  state = transition(state, { type: 'connect', source: 'rear', key: 'e1', value: true });
  rerender(panel());
  press('Clear · E1 loss of sync');
  expect(state.history.some((a) => a.id === 'e1-loss')).toBe(false);
  expect(snapshot(state).service).toBe(true);
  press('Events');
  expect(screen.getByText('Alarm condition still active')).toBeVisible();
});

it('requires explicit confirmation before NMS applies a change; updates the live service and locks on SNMP loss', () => {
  let state = initial({ allowed: ['crossConnect'] });
  const panel = () => (
    <Remote
      {...station(state, {
        selected: 'mp',
        send: (command) => {
          state = transition(state, command);
        },
      })}
      mode="nms"
    />
  );
  const { rerender } = render(panel());
  const press = (name: string) => {
    click(name);
    rerender(panel());
  };
  press('View only');
  press('Configuration');
  expect(screen.getByLabelText('Cross-connect')).toBeDisabled();
  press('Control');
  expect(screen.getByLabelText('Clock source')).toBeDisabled();
  change('Cross-connect', 'false');
  press('Apply');
  expect(state.values.crossConnect).toBe(true);
  press('Cancel action');
  expect(state.values.crossConnect).toBe(true);
  change('Cross-connect', 'false');
  press('Apply');
  press('Confirm');
  expect(state.events.at(-1)?.command).toEqual({
    type: 'set',
    source: 'nms',
    key: 'crossConnect',
    value: false,
  });
  expect(snapshot(state).service).toBe(false);
  change('Cross-connect', 'true');
  press('Apply');
  press('Confirm');
  expect(snapshot(state).service).toBe(true);
  change('Cross-connect', 'false');
  press('Apply');
  state = { ...state, faults: { ...state.faults, snmp: true } };
  rerender(panel());
  expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
  expect(screen.queryByLabelText('Cross-connect')).toBeNull();
  expect(snapshot(state).service).toBe(true);
});

it('offers web alarm location and a separate station console to read-only operators', () => {
  const state = initial({ values: { mute: true } });
  state.access.buc = 'view';
  const props = station(state, { lang: 'vi' });
  render(<Remote {...props} mode="buc" />);
  click('Status');
  click('Events');
  expect(screen.queryByRole('button', { name: /ACK · Đã khóa phát RF/ })).toBeNull();
  click('Đã khóa phát RF');
  expect(props.open).toHaveBeenCalledWith('diagram', 'buc');
  click('Quản lý cảnh báo tại NMS');
  expect(props.open).toHaveBeenCalledWith('nms', 'buc');
});

it('never sends free text from invalid IP drafts to the event/replay channel', () => {
  const state = initial({ chain: 'tdma' });
  state.access.cel = 'control';
  const props = station(state);
  render(<Remote {...props} mode="cel" />);
  click('Site setup');
  change('IP address', 'not-an-ip');
  click('Apply');
  expect(props.send).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent(/192\.0\.2/);
});

it('does not leak command results across devices, and warns about simulated RF during maintenance', () => {
  let state = initial({ values: { maintenance: true } });
  state = transition(state, { type: 'access', source: 'web', key: 'buc', value: 'control' });
  state = transition(state, { type: 'set', source: 'web', key: 'attenuation', value: 1 });
  const { rerender } = render(<Remote {...station(state)} mode="modem" />);
  expect(screen.queryByText(/attenuation/i)).toBeNull();
  state = transition(state, { type: 'access', source: 'web', key: 'cdm', value: 'view' });
  rerender(<Remote {...station(state)} mode="modem" />);
  expect(screen.getByRole('alert')).toHaveTextContent('Maintenance: disable transmission');
  rerender(<Remote {...station(state, { lang: 'vi' })} mode="modem" />);
  expect(screen.getByRole('alert')).toHaveTextContent('Bảo dưỡng: phải tắt phát');
});

it('reports automatic protection in the operator log without revealing the trainer command', () => {
  let state = initial();
  state.access.nms = 'view';
  state = transition(state, { type: 'fault', source: 'trainer', key: 'cdmMain', value: true });
  expect(snapshot(state).backup.cdm).toBe(true);
  render(<Remote {...station(state)} mode="nms" />);
  click('Events');
  expect(screen.getByText(/standby/i)).toBeVisible();
  expect(screen.queryByText(/trainer|cdmMain/i)).toBeNull();
});

it('acknowledges a native BUC alarm via the BUC control session without modifying the root fault', () => {
  let state = initial({ faults: { bucHot: true } });
  state = transition(state, { type: 'access', key: 'buc', source: 'web', value: 'control' });
  const panel = () => (
    <Remote
      {...station(state, {
        send: (cmd) => {
          state = transition(state, cmd);
        },
      })}
      mode="buc"
    />
  );
  const { rerender } = render(panel());
  click('Status');
  click('Events');
  click('ACK · Thermal protection');
  rerender(panel());
  expect(state.events.at(-1)).toMatchObject({
    accepted: true,
    command: { source: 'web', type: 'ack', key: 'thermal' },
  });
  expect(snapshot(state).alarms.find((a) => a.id === 'thermal')?.ack).toBe(true);
  expect(snapshot(state).tx).toBe(false);
});

it('provides scoped SNMP alarm reads and Telnet status without requiring a working web service', () => {
  let state = initial({ faults: { web: true, bucHot: true } });
  const panel = () => (
    <Remote
      {...station(state, {
        send: (c) => {
          state = transition(state, c);
        },
      })}
      mode="buc"
    />
  );
  const { rerender } = render(panel());
  click('SNMP');
  click('View only');
  rerender(panel());
  const run = (line: string) => {
    change('Command', line);
    fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter' });
    rerender(panel());
  };
  expect(screen.getByRole('region', { name: 'MIB Browser' })).toBeVisible();
  click('Telnet');
  click('Control');
  rerender(panel());
  run('<1/TMP?');
  expect(screen.getByRole('log')).toHaveTextContent(/TMP=\+98.0/);
  expect(state.events.at(-1)).toMatchObject({
    accepted: true,
    command: { type: 'inspect', source: 'telnet' },
  });
});

it('moves keyboard focus to safe cancellation and restores it to the invoking command on Escape', () => {
  const state = initial();
  state.access.cdm = 'control';
  render(<Remote {...station(state)} mode="modem" />);
  click('Maintenance');
  const reboot = button('Reboot');
  reboot.focus();
  fireEvent.click(reboot);
  expect(button('Cancel action')).toHaveFocus();
  fireEvent.keyDown(button('Cancel action'), { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
  expect(reboot).toHaveFocus();
});

it('keeps LNB voltage and bias in the active modem save group and reports unsaved values until persisted', () => {
  let state = initial();
  state.access.cdm = 'control';
  const panel = () => (
    <Remote
      {...station(state, {
        send: (cmd) => {
          state = transition(state, cmd);
        },
      })}
      mode="modem"
    />
  );
  const { rerender } = render(panel());
  click('Configuration');
  click('LNB');
  change('LNB voltage (V)', '18');
  click('Submit LNB Controls');
  rerender(panel());
  expect(state.values.lnbVoltage).toBe(18);
  expect(state.stored.lnbVoltage).toBe(13);
  click('Maintenance');
  expect(screen.getByText(/Unsaved: LNB voltage/)).toBeVisible();
  click('Save');
  click('Confirm');
  rerender(panel());
  expect(state.stored.lnbVoltage).toBe(18);
  expect(screen.getByText('Unsaved: —')).toBeVisible();
});

it('records real CDM web/SNMP/Telnet changes across transports, rejecting over-range writes and trainer fields', () => {
  let state = initial();
  const panel = () => (
    <Remote
      {...station(state, {
        send: (cmd) => {
          state = transition(state, cmd);
        },
      })}
      mode="modem"
    />
  );
  const { rerender } = render(panel());
  click('SNMP');
  click('Control');
  rerender(panel());
  fireEvent.click(screen.getByRole('radio', { name: 'TST.txPower' }));
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '-1000' } });
  expect(button('SET')).toBeDisabled();
  expect(state.events).toHaveLength(1);
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '-22' } });
  click('SET');
  rerender(panel());
  expect(state.values.txPower).toBe(-22);
  expect(screen.queryByRole('radio', { name: 'TST.temperature' })).toBeNull();
  click('Telnet');
  const run = (line: string) => {
    change('Command', line);
    fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter' });
    rerender(panel());
  };
  run('<1/TPL?');
  expect(screen.getByRole('log')).toHaveTextContent('>0001/TPL=22.0');
  run('<1/TMD=0');
  expect(state.values.modulation).toBe('BPSK');
  expect(snapshot(state).lock).toBe(false);
  run('<1/TMD?');
  expect(screen.getByRole('log')).toHaveTextContent('>0001/TMD=0');
  run('<1/TMD=1');
  expect(snapshot(state).lock).toBe(true);
  click('HTTP');
  click('Configuration');
  click('Modem');
  expect(screen.getByLabelText('Modulation Type')).toHaveValue('QPSK');
  expect(screen.getByLabelText('Tx Power Level (dBm)')).toHaveValue(-22);
  expect(state.events.every((e) => e.accepted)).toBe(true);
});
