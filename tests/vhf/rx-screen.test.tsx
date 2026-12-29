import { useReducer } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Rack } from '@/modules/operations/vhf/Rack';
import { initial, snapshot, transition } from '@/modules/operations/vhf/engine';

function mount(start = initial()) {
  let latest = start;
  function Receiver() {
    const [state, send] = useReducer(transition, start);
    latest = state;
    return <Rack state={state} view={snapshot(state)} lang="en" send={send} />;
  }
  render(<Receiver />);
  return () => latest;
}
const display = () => screen.getByRole('group', { name: 'RX display' });
const lcd = () => within(display());
const key = (letter: string) => screen.getByRole('button', { name: new RegExp(`^RX ${letter} ·`) });
const press = (letters: string) => { for (const letter of letters) fireEvent.click(key(letter)); };

it('shows only the live receiver readout and Menu / SQ legends over unmarked keys', () => {
  const read = mount(initial({ values: { rxFrequency: 126150, rxStandby: true } }));
  expect(display().textContent).toBe('AC126.150AMMenuSQ');
  for (const k of 'ABC') expect(key(k)).toHaveTextContent(/^$/);
  expect(key('B')).toHaveAccessibleName(/IP/);
  press('C');
  expect(read().values.squelch).toBe(false);
  expect(display().textContent).toBe('AC126.150AMMenuSQ');
  expect(key('C')).toHaveAccessibleDescription('Squelch off');
});

it('opens both LAN ports on the blank B key together, then B returns to the DC readout', () => {
  const values = { rxIp1: '192.0.2.78', rxMask1: '255.255.255.0', rxIp2: '198.51.100.99', rxMask2: '255.255.0.0', rxGateway: '192.0.2.1' };
  mount(initial({ connections: { rxAc: false }, values }));
  press('B');
  for (const row of ['Network Ipv4 :', `IP1: ${values.rxIp1}`, `NM1: ${values.rxMask1}`, `IP2: ${values.rxIp2}`, `NM2: ${values.rxMask2}`, `DGW: ${values.rxGateway}`]) {
    expect(lcd().getByText(row)).toBeVisible();
  }
  expect(screen.queryByRole('button', { name: /^RX Back/ })).toBeNull();
  press('B');
  expect(display().textContent).toBe('DC118.000AMMenuSQ');
});

const selected = () => display().querySelector('[aria-current=true]')?.textContent;
const rows = () => Array.from(display().querySelectorAll('[data-selected]'), row => row.textContent);
const knob = () => screen.getByRole('button', { name: /^RX Scroll\/Select/ });
const turn = (key = 'ArrowRight') => fireEvent.keyDown(knob(), { key });
const push = () => fireEvent.click(knob());

it('scrolls four Main rows, wraps with A, and exits with the physical ... selection', () => {
  mount();
  press('A');
  expect(rows()).toEqual(['...', 'Radio control', 'Rx config', 'Interface config']);
  expect(selected()).toBe('...');
  expect(display()).toHaveTextContent('▲▼↵');
  press('A');
  expect(rows()).toEqual(['Interface config', 'Bite system', 'Access menu', 'System info']);
  expect(selected()).toBe('System info');
  press('BC');
  expect(display()).toHaveTextContent('MenuSQ');
});

it('previews a stored channel below the live frequency until C recalls it', () => {
  const read = mount(initial({ values: { rxFrequency: 127000 } }));
  push();
  turn();
  expect(display().textContent).toBe('AC127.000AMCH02:118.025RCL');
  expect(lcd().getByText('RCL').closest('[data-inverse=true]')).not.toBeNull();
  expect(read().values.rxFrequency).toBe(127000);
  press('C');
  expect(display().textContent).toBe('AC118.025AMMenuSQ');
  expect(read().stored.rxFrequency).toBe(118025);
});

it('cycles speaker, headset and intensity as graphical scales with live levels, then exits on S', () => {
  const read = mount(initial({ values: { rxSingle: true } }));
  for (const [name, field] of [['Speaker', 'speakerVolume'], ['Headset', 'rxVolume'], ['Intensity', 'rxBrightness']]) {
    const before = Number(read().values[field]);
    push();
    turn('ArrowLeft');
    const gauge = lcd().getByRole('meter', { name });
    expect(gauge.querySelector('svg')).not.toBeNull();
    expect(gauge).toHaveAttribute('aria-valuenow', String(before - 1));
    expect(read().values[field]).toBe(before - 1);
    expect(display().textContent).toBe('AC118.000AM');
    expect(display().querySelector('meter')).toBeNull();
  }
  push();
  expect(display()).toHaveTextContent('MenuSQ');
  expect(read().stored.rxBrightness).toBe(79);
});

it('underlines the tuning position, commits the draft on S and clears/stores CH100 with B/C', () => {
  const read = mount();
  push(); push(); push(); push();
  expect(display().querySelector('u')).toHaveTextContent('00');
  expect(display()).toHaveTextContent('◀▶↵');
  press('A');
  expect(display().querySelector('u')).toHaveTextContent(/^0$/);
  press('B');
  turn();
  expect(display()).toHaveTextContent('118.005');
  expect(read().values.rxFrequency).toBe(118000);
  push();
  turn('ArrowLeft');
  expect(display().textContent).toBe('AC118.005AMCH100ClearStore');
  press('B');
  expect(display().textContent).toBe('AC118.005AMCH100Store');
  expect(read().channels.rx[99]).toBe(0);
  press('C');
  expect(read().storedChannels.rx[99]).toBe(118005);
  expect(display()).toHaveTextContent('MenuSQ');
});

it('lets an Operator leave PIN / access by ... without submitting or escalating', () => {
  const read = mount(initial({ values: { rxLevel: 'Operator' } }));
  press('A');
  expect(rows()).toEqual(['...', 'Access menu', 'System info']);
  press('BCBC');
  expect(display()).toHaveTextContent('Menu PIN code');
  for (const key of '1881') fireEvent.keyDown(knob(), { key });
  expect(display()).not.toHaveTextContent('1881');
  press('C');
  expect(display()).toHaveTextContent('Access control');
  press('BB');
  expect(display()).toHaveTextContent('...');
  press('C');
  expect(display()).toHaveTextContent('Access menu');
  press('ACAC');
  expect(display()).toHaveTextContent('MenuSQ');
  expect(read().values.rxLevel).toBe('Operator');
  expect(read().events.some(e => e.command.type === 'access')).toBe(false);
});

it('matches clockwise to A / up, counterclockwise to B / down and S to enter on Technician menus', () => {
  mount(initial({ values: { rxLevel: 'Technician' } }));
  press('A');
  turn();
  expect(selected()).toBe('System info');
  expect(rows()).toEqual(['Radio control', 'Bite system', 'Access menu', 'System info']);
  push();
  turn('ArrowLeft');
  expect(selected()).toBe('Type');
  push();
  expect(display()).toHaveTextContent('RA-7203');
  press('C');
  expect(selected()).toBe('Type');
  press('ACBC');
  expect(display()).toHaveTextContent('MenuSQ');
});

it('keeps the physical SQ pushbutton momentary and reports squelch bypass on the LCD', () => {
  const read = mount();
  expect(key('C')).not.toHaveAttribute('aria-pressed', 'true');
  expect(key('C')).toHaveAccessibleDescription('Squelch on');
  expect(lcd().getByText('SQ').closest('[data-inverse=true]')).toBeNull();
  press('C');
  expect(lcd().getByText('SQ').closest('[data-inverse=true]')).not.toBeNull();
  press('C');
  expect(read().values.squelch).toBe(true);
  expect(lcd().getByText('SQ').closest('[data-inverse=true]')).toBeNull();
});

it('can inspect an unchanged setting and return via C without a phantom edit', () => {
  const read = mount();
  press('ABCBC');
  expect(display()).toHaveTextContent('Operation mode: Main');
  press('CACAC');
  expect(display()).toHaveTextContent('MenuSQ');
  expect(read().events.some(e => e.command.type === 'set')).toBe(false);
});

it('exits a BITE alarm without acknowledging, then acknowledges with C on the second visit', () => {
  const read = mount(initial({ faults: { rxRf: true } }));
  press('ABBBBCBCBC');
  expect(display()).toHaveTextContent('RX LO unlocked');
  press('A');
  expect(read().ack).not.toContain('rxRf');
  press('CC');
  expect(read().ack).toContain('rxRf');
  press('ACACBBBC');
  expect(display()).toHaveTextContent('MenuSQ');
});

it('does not offer a phantom RCL or send an empty recall', () => {
  const state = initial();
  state.channels.rx.fill(0);
  const read = mount(state);
  push();
  expect(display()).toHaveTextContent('CH: No channels');
  expect(key('C')).not.toHaveAccessibleName(/RCL/);
  press('C');
  expect(read().events.some(e => e.command.type === 'recall')).toBe(false);
  expect(display()).toHaveTextContent('MenuSQ');
});

it('uses the receiver dot matrix for live network rows and the RSSI readout including its unit', () => {
  mount();
  press('B');
  const matrix = (text: string) => lcd().getByText(text).parentElement?.querySelector('svg path');
  expect(matrix('IP1: 192.0.2.11')).toBeTruthy();
  press('CABBCBBCBBBC');
  expect(matrix('RSSI SQ level')).toBeTruthy();
  expect(matrix('20 dBµV')).toBeTruthy();
});
