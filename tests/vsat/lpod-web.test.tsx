import { useReducer } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { initial, snapshot, transition, type Options } from '@/modules/operations/vsat/engine';
import { LpodWeb } from '@/modules/operations/vsat/LpodWeb';

afterEach(cleanup);

function setup(options: Options = {}, writable = true, disabled = false) {
  const open = vi.fn();
  const sent = vi.fn();
  const seed = initial(options);
  seed.access.buc = writable ? 'control' : 'view';
  function Rig() {
    const [state, dispatch] = useReducer(transition, seed);
    return (
      <LpodWeb
        state={state}
        view={snapshot(state)}
        lang="en"
        selected="buc"
        select={vi.fn()}
        disabled={disabled}
        writable={writable}
        open={open}
        send={(cmd) => {
          sent(cmd);
          dispatch(cmd);
        }}
      />
    );
  }
  render(<Rig />);
  return { open, sent };
}

const tab = (name: string) =>
  fireEvent.click(within(screen.getByRole('navigation', { name: 'LPOD' })).getByRole('button', { name }));
const page = (name: string) =>
  fireEvent.click(within(screen.getByRole('navigation', { name: /^LPOD / })).getByRole('button', { name }));

it('uses the Rev 10 two-level menu, keeps admin separate from control, and routes LNB to its owner', () => {
  const { sent, open } = setup();
  expect(screen.getByRole('button', { name: 'Home', current: 'page' })).toBeVisible();
  page('Contact');
  page('Support');
  expect(screen.queryByRole('textbox')).toBeNull();
  tab('Admin');
  for (const name of ['Access', 'SNMP']) {
    page(name);
    expect(screen.getByText(/Administrator/)).toBeVisible();
    expect(document.querySelector('input')).toBeNull();
  }
  tab('Config');
  expect(screen.getByRole('button', { name: 'Amplifier', current: 'page' })).toBeVisible();
  page('LNB');
  fireEvent.click(screen.getByRole('button', { name: /CDM/ }));
  expect(open).toHaveBeenCalledWith('modem', 'lnb');
  expect(sent).not.toHaveBeenCalled();
});

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const groupButton = (group: string, name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole('button', { name });

it('validates the whole amplifier draft, sends only changed keys and leaves the other draft intact', () => {
  const { sent } = setup();
  tab('Config');
  page('Amplifier');
  expect(screen.queryByLabelText(/gain/i)).toBeNull();
  const apply = () => groupButton('Amplifier', 'Change Configuration');
  change('Ref Freq Adjust (0-255)', '120');
  change('Mute', 'true');
  for (const input of ['', '20.25', '1.1']) {
    change('Attenuation (dB)', input);
    expect(screen.getByLabelText('Attenuation (dB)')).toHaveAttribute('aria-invalid', 'true');
    expect(apply()).toBeDisabled();
  }
  fireEvent.click(groupButton('Amplifier', 'Reset'));
  expect(screen.getByLabelText('Mute')).toHaveValue('false');
  expect(sent).not.toHaveBeenCalled();
  change('Attenuation (dB)', '1.25');
  change('Mute', 'true');
  fireEvent.click(apply());
  expect(sent.mock.calls).toEqual([
    [{ type: 'set', source: 'web', key: 'attenuation', value: 1.25 }],
    [{ type: 'set', source: 'web', key: 'mute', value: true }],
  ]);
  expect(apply()).toBeDisabled();
  expect(screen.getByLabelText('Ref Freq Adjust (0-255)')).toHaveValue(120);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(screen.getByLabelText('Ref Freq Adjust (0-255)')).toHaveValue(87);
  expect(screen.getByLabelText('Attenuation (dB)')).toHaveValue(1.25);
});

it('keeps numeric baud and enum modes typed and applies each group separately', () => {
  const { sent } = setup();
  tab('Config');
  change('Remote Address', '9999');
  change('Baud Rate', '38400');
  change('Amplifier', 'false');
  change('Fault Recovery', 'false');
  change('Attenuation Offset', '0.25');
  change('AUX Mute', 'true');
  change('Offline Mute', 'MuteTx+LNB');
  change('Ext Ref Mute', 'true');
  change('Ref Freq Adjust (0-255)', '0');
  change('FSK Address', '15');
  change('Low Forward Power Threshold (dBm)', '31.55');
  fireEvent.click(groupButton('Serial', 'Change Serial Configuration'));
  expect(sent).toHaveBeenCalledTimes(2);
  fireEvent.click(groupButton('Amplifier', 'Change Configuration'));
  fireEvent.click(groupButton('Reference', 'Change Configuration · Reference'));
  fireEvent.click(
    groupButton('Low Forward Power Threshold (dBm)', 'Change · Low Forward Power Threshold (dBm)'),
  );
  fireEvent.click(groupButton('FSK Address', 'Change · FSK Address'));
  expect(Object.fromEntries(sent.mock.calls.map(([cmd]) => [cmd.key, cmd.value]))).toEqual({
    remoteAddress: 9999,
    baudRate: 38400,
    amp: false,
    autoRecovery: false,
    attOffset: 0.25,
    auxMute: true,
    offlineMute: 'MuteTx+LNB',
    refAdjust: 0,
    extRefMute: true,
    lowForward: 31.55,
    fskAddress: 15,
  });
});

it.each([
  [true, false],
  [false, false],
  [true, true],
])('gates fields by scenario, access and disabled (%s, %s)', (writable, disabled) => {
  const { sent } = setup({ allowed: ['attenuation'] }, writable, disabled);
  tab('Config');
  expect(screen.getByLabelText('Mute')).toBeDisabled();
  expect(screen.getByLabelText('FSK Address')).toBeDisabled();
  const attenuation = screen.getByLabelText('Attenuation (dB)');
  if (writable && !disabled) expect(attenuation).toBeEnabled();
  else expect(attenuation).toBeDisabled();
  expect(sent).not.toHaveBeenCalled();
});

it('shows BUC faults from the engine and preserves ACK, jump, NMS and operator events', () => {
  const { sent, open } = setup({ faults: { bucHot: true } });
  tab('Status');
  expect(screen.getByText('FAULT')).toBeVisible();
  page('Status');
  expect(screen.getByText('Heatsink Temperature')).toBeVisible();
  page('Events');
  fireEvent.click(screen.getByRole('button', { name: 'ACK · Thermal protection' }));
  expect(sent).toHaveBeenCalledWith({ type: 'ack', key: 'thermal', source: 'web' });
  expect(screen.getByRole('button', { name: 'ACK · Thermal protection' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Thermal protection' }));
  expect(open).toHaveBeenCalledWith('diagram', 'buc');
  fireEvent.click(screen.getByRole('button', { name: 'Manage alarms in NMS' }));
  expect(open).toHaveBeenCalledWith('nms', 'buc');
  expect(screen.getByLabelText(/Rejected commands only/)).toBeVisible();
  page('Summary');
  expect(screen.getByText('FAULT')).toBeVisible();
});

it('keeps Utility firmware, Save and soft reboot behind existing TST actions', () => {
  const { sent } = setup();
  tab('Config');
  page('Utility');
  change('Firmware bank', 'TST-B');
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(sent).toHaveBeenCalledWith({ type: 'set', source: 'web', key: 'firmware', value: 'TST-B' });
  for (const name of ['Save', 'Reboot']) {
    fireEvent.click(screen.getByRole('button', { name }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(sent).toHaveBeenLastCalledWith({ type: name.toLowerCase(), key: 'buc', source: 'web' });
  }
});

it('shows only sampled TST readings on Statistics and Trending Graphs and resets the power unit', () => {
  setup({ values: { temperature: 56 } });
  tab('Status');
  page('Statistics');
  expect(screen.getByRole('cell', { name: '56 °C' })).toBeVisible();
  page('Trending Graphs');
  expect(screen.getByRole('img', { name: /Temperature: 56 °C/ })).toBeVisible();
  expect(screen.getByRole('img', { name: /Power: .* dBm/ })).toBeVisible();
  change('Amplified Output Power', 'W');
  expect(screen.getByRole('img', { name: /Power: .* W/ })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(screen.getByRole('img', { name: /Power: .* dBm/ })).toBeVisible();
  page('FETs');
  expect(screen.getByText(/No individual FET readings/)).toBeVisible();
});
