import { StrictMode, useReducer } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Rack } from '@/modules/operations/vhf/Rack';
import { menu, quickKeys, type Entry } from '@/modules/operations/vhf/rackMenu';
import { initial, levels, params, snapshot, transition, type Command, type State } from '@/modules/operations/vhf/engine';

function mount(start = initial()) {
  const sent = vi.fn<(command: Command) => void>();
  let latest = start;
  function Fixture() {
    const [state, dispatch] = useReducer(transition, start);
    latest = state;
    return <><button type="button" onClick={() => dispatch({ source: 'system', type: 'tick', ms: 2000 })}>Tick</button>
      <Rack state={state} view={snapshot(state)} lang="en" send={command => { sent(command); dispatch(command); }} /></>;
  }
  const { unmount } = render(<StrictMode><Fixture /></StrictMode>);
  return { sent, read: (): State => latest, unmount };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tx = () => within(screen.getByRole('region', { name: /TA-7650/ }));
const tick = () => fireEvent.click(button('Tick'));

describe('TST front rack', () => {
  it('keys on PTT down and releases exactly once on lost focus despite rerenders', () => {
    const { sent, read } = mount();
    const key = button(/TX PTT/);
    fireEvent.pointerDown(key, { pointerId: 3, button: 0, pointerType: 'touch' });
    expect(sent).toHaveBeenCalledWith({ source: 'front', unit: 'tx', type: 'press' });
    expect(snapshot(read()).keyed).toBe(true);
    expect(tx().getByRole('img', { name: /OUT/ })).toHaveAttribute('data-light', 'yellow');
    tick();
    fireEvent.blur(window);
    fireEvent.pointerUp(key, { pointerId: 3 });
    expect(sent.mock.calls.map(([c]) => c.type)).toEqual(['press', 'release']);
    expect(snapshot(read()).keyed).toBe(false);
  });

  it('cancels PTT on blur, pointercancel, or removal, ignoring repeated keyboard events', () => {
    const { sent, unmount } = mount();
    const key = button(/TX PTT/);
    fireEvent.keyDown(key, { key: ' ' });
    fireEvent.keyDown(key, { key: ' ', repeat: true });
    fireEvent.blur(key);
    fireEvent.pointerDown(key, { pointerId: 7, button: 0 });
    fireEvent.pointerCancel(key, { pointerId: 7 });
    fireEvent.keyDown(key, { key: 'Enter' });
    unmount();
    expect(sent.mock.calls.map(([c]) => c.type)).toEqual(['press', 'release', 'press', 'release', 'press', 'release']);
  });

  it('needs a full two-second power hold and accepts both keyboard and touch', () => {
    const { read, sent } = mount();
    const key = button(/RX ON\/OFF/);
    fireEvent.keyDown(key, { key: 'Enter' });
    fireEvent.keyUp(key, { key: 'Enter' });
    expect(snapshot(read()).rx).toBe(true);
    fireEvent.pointerDown(key, { pointerId: 4, button: 0, pointerType: 'touch' });
    tick();
    fireEvent.pointerUp(key, { pointerId: 4 });
    expect(snapshot(read()).rx).toBe(false);
    expect(sent).toHaveBeenCalledWith({ type: 'power', source: 'front', unit: 'rx', ms: 2000 });
    fireEvent.keyDown(key, { key: ' ' });
    tick();
    fireEvent.keyUp(key, { key: ' ' });
    tick();
    expect(snapshot(read()).rx).toBe(true);
  });
});

const select = () => fireEvent.click(button(/TX Scroll\/Select/));
const soft = (letter: string) => fireEvent.click(button(new RegExp(`^TX ${letter} ·`)));
function cw(n: number) {
  for (let k = 0; k < n; k++) fireEvent.keyDown(button(/TX Scroll\/Select/), { key: 'ArrowRight' });
}

function openTx(label:string) {
  const panel = tx().getByRole('group',{ name: 'TX display' });
  for(let i=0; i<60; i++) {
    if(panel.querySelector('[aria-current=true]')?.textContent === label){select();return;}
    soft('B');
  }
  throw Error(`TX item not found: ${label} (${panel.textContent})`);
}
function enterCode(code:string) {
  for(const [i,digit] of [...code.padEnd(4,'–')].entries()) {
    if(i) soft('B');
    if(digit==='–')fireEvent.keyDown(button(/TX Scroll/),{key:'ArrowLeft'});
    else cw(Number(digit));
  }
}

describe('Front panel menus' , () => {
  it('uses the manual quick cycle, changes mixed channel, stores CH 02 and returns to main', () => {
    const { read } = mount();
    select();
    expect(tx().getByText(/CH 01/)).toBeVisible();
    select();
    select();
    cw(1);
    soft('C');
    expect(read().values.txFrequency).toBe(118005);
    select(); select(); select(); select();
    cw(1);
    soft('C');
    expect(read().channels.tx[1]).toBe(118005);
    expect(read().stored.txFrequency).toBe(118005);
  });

  it('uses the engine for squelch, speaker and front connectors', () => {
    const { read } = mount();
    const { squelch, speakerVolume } = read().values;
    fireEvent.click(button(/^RX C ·/));
    expect(read().values.squelch).toBe(!squelch);
    fireEvent.wheel(button(/RX Scroll\/Select/), { deltaY: -30 });
    expect(read().values.speakerVolume).toBeGreaterThan(Number(speakerVolume));
    const was = read().connections.mic;
    fireEvent.click(button(/TX Mic\/Headset/));
    expect(read().connections.mic).toBe(!was);
  });

  it('reports inspected alarms, independent of acknowledgement and fault state', () => {
    const { read, sent } = mount(initial({ faults: { pa: true } }));
    soft('A'); openTx('Bite system'); openTx('Alarms'); soft('B');
    expect(tx().getByRole('img', { name: /AL ·/ })).toHaveAttribute('data-light', 'red');
    select();
    expect(sent).toHaveBeenCalledWith({ type: 'inspect', unit: 'tx', source: 'front', key: 'pa' });
    soft('C');
    expect(snapshot(read()).alarms.find(a => a.id === 'pa')?.ack).toBe(false);
    expect(sent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'ack' }));
    expect(read().faults.pa).toBe(true);
  });

  it('hides SysOp menus until PIN + access control and never persists PIN', () => {
    const { read } = mount(initial({ values: { txLevel: 'Restricted' }, pin: '1000' }));
    soft('A');
    expect(tx().queryByText('Radio control')).toBeNull();
    expect(tx().getByText('Access menu')).toBeVisible();
    openTx('Access menu'); openTx('Menu PIN code');
    cw(1); soft('C');
    expect(tx().getByText('Access control')).toBeVisible();
    cw(3); soft('C');
    expect(read().values.txLevel).toBe('SysOp');
    expect(read().events.some(e => 'pin' in e.command)).toBe(false);
    soft('A');
    expect(tx().getByText('Radio control')).toBeVisible();
  });

  it('navigates to RF output via the same knob by pointer drag, applies one step, saves on exit', () => {
    const { read } = mount();
    soft('A');
    const encoder = button(/TX Scroll\/Select/);
    fireEvent.pointerDown(encoder, { button: 0, clientX: 0, clientY: 20, pointerType: 'mouse', pointerId: 1 });
    fireEvent.pointerMove(encoder, { clientX: -24, clientY: 8, pointerId: 1 });
    fireEvent.pointerUp(encoder, { pointerId: 1 });
    fireEvent.click(encoder, { detail: 1 });
    select(); soft('B'); select(); soft('B'); select();
    soft('B'); soft('C');
    expect(read().values.txPower).toBe(46.9);
    expect(read().dirty.tx).toBe(true);
    fireEvent.keyDown(encoder, { key: 'Escape' });
    fireEvent.keyDown(encoder, { key: 'Escape' });
    fireEvent.keyDown(encoder, { key: 'Escape' });
    expect(read().stored.txPower).toBe(46.9);
  });
});

describe('Feedback and save boundaries', () => {
  it('does not mask a denied frequency change with a success on main', () => {
    const { read } = mount(initial({ allowed: [] }));
    select(); select(); select(); cw(1); soft('C');
    expect(read().values.txFrequency).toBe(118000);
    expect(tx().getByRole('group', {name:'TX display'})).toHaveTextContent('118.000');
    expect(tx().queryByText(/Rejected/)).toBeNull();
    expect(read().events.at(-1)?.accepted).toBe(false);
  });
  it('saves the access change on return to main', () => {
    const { read } = mount(initial({ values: { txLevel: 'Operator' } }));
    soft('A'); openTx('Access menu'); openTx('Menu PIN code');
    enterCode('1881');
    soft('C'); cw(1); soft('C');
    expect(read().stored.txLevel).toBe('Technician');
  });
  it.each([
    [86, true, 'red'],
    [85, true, 'off'],
    [86, false, 'off'],
  ] as const)('PSU BITE at %i °C with REM=%s drives only TX AL (%s)', (psuTemperature, rem, light) => {
    mount(initial({ values: { psuTemperature }, connections: { rem } }));
    expect(tx().getByRole('img', { name: /AL ·/ })).toHaveAttribute('data-light', light);
    const rx = within(screen.getByRole('region', { name: /RA-7203/ }));
    expect(rx.getByRole('img', { name: /AL ·/ })).toHaveAttribute('data-light', 'off');
  });

  it('shows the two real PSU indicators and responds to supply changes', () => {
    mount(initial({ connections: { ac: false } }));
    const psu = within(screen.getByRole('region', { name: /PSU-7006/ }));
    expect(psu.getAllByRole('img')).toHaveLength(2);
    expect(psu.getByRole('img', { name: /AC ·/ })).toHaveAttribute('data-light', 'off');
    expect(psu.getByRole('img', { name: /ON ·/ })).toHaveAttribute('data-light', 'green');
    expect(tx().getByText('DC')).toBeVisible();
  });
  it('can inspect LAN settings with B and zoom RX without changing the operating state', () => {
    const { read } = mount();
    soft('B');
    expect(tx().getByText(/192.0.2.10/)).toBeVisible();
    cw(1);
    expect(tx().getByText(/198.51.100.10/)).toBeVisible();
    fireEvent.click(button('RA-7203'));
    expect(screen.queryByRole('region', { name: /TA-7650/ })).toBeNull();
    expect(read().events).toHaveLength(0);
  });
});

describe('TST display responses', () => {
  it('gives transient speaker feedback without leaving the RX default screen', () => {
    mount();
    fireEvent.keyDown(button(/RX Scroll\/Select/), { key: 'ArrowRight' });
    const rx = within(screen.getByRole('region', { name: /RA-7203/ }));
    expect(rx.getByRole('meter', { name: 'Speaker' })).toHaveAttribute('aria-valuenow', '51');
    tick();
    expect(rx.queryByRole('meter')).toBeNull();
    expect(rx.getByText('Menu')).toBeVisible();
  });
  it('keeps the reason for a blocked PTT visible after key-up', () => {
    const { read } = mount(initial({ values: { keySource: 'Line' } }));
    const key = button(/TX PTT/);
    fireEvent.keyDown(key, { key: ' ' });
    fireEvent.keyUp(key, { key: ' ' });
    expect(read().events.at(-1)?.reason).toBe('key-source');
    expect(snapshot(read()).keyed).toBe(false);
  });
  it('sets large port values by encoder only and clamps the upper limit', () => {
    const { read } = mount(initial({values:{txSnmp:16299}}));
    soft('A');openTx('Interface config');openTx('LAN');openTx('SNMP port');
    const dial=button(/TX Scroll/);
    for(const key of '65536')fireEvent.keyDown(dial,{key});
    expect(tx().getByRole('group',{name:'TX display'})).toHaveTextContent('16299');
    cw(1);soft('C');expect(read().values.txSnmp).toBe(16300);
    select();fireEvent.pointerDown(dial,{button:0,pointerId:4,pointerType:'mouse',clientX:0,clientY:5});
    fireEvent.pointerMove(dial,{pointerId:4,clientX:600000,clientY:5});fireEvent.pointerUp(dial,{pointerId:4});
    soft('C');expect(read().values.txSnmp).toBe(65535);
  });
  it('shows manual status lamps, including SWR, service priority over SIP and no extra PSU lamps', () => {
    mount(initial({ faults: { highSwr: true }, values: { txService: true, rxStandby: true } }));
    expect(tx().getByText('Service')).toBeVisible();
    for (const [label, color] of [['REM','red'],['LOW','yellow'],['SWR','red'],['AL','red'],['OUT','off']]) {
      expect(tx().getByRole('img', { name: new RegExp(`^${label} ·`) })).toHaveAttribute('data-light', color);
    }
    const rx = within(screen.getByRole('region', { name: /RA-7203/ }));
    expect(rx.getByRole('img', { name: /^STBY ·/ })).toHaveAttribute('data-light', 'yellow');
    expect(rx.getByRole('img', { name: /^SQ ·/ })).toHaveAttribute('data-light', 'off');
  });
});

describe('Manual front labels and key paths', () => {
  it('prints the power and test-key legends and navigates B = down, C = enter', () => {
    mount();
    expect(tx().getByText('PTT')).toBeVisible();
    expect(tx().getByText('ON/OFF')).toBeVisible();
    soft('A'); soft('B'); soft('B'); soft('C');
    expect(tx().getByText('Tx config')).toBeVisible();
    expect(tx().getByText('AM')).toBeVisible();
  });
  it('reaches CH 100 and can clear the preset without changing the live designator', () => {
    const { read } = mount();
    select(); fireEvent.keyDown(button(/TX Scroll/),{key:'ArrowLeft'});
    expect(tx().getByText('CH 100:')).toBeVisible();
    soft('C');
    expect(read().values.txFrequency).toBe(120475);
    select(); select(); select(); select(); fireEvent.keyDown(button(/TX Scroll/),{key:'ArrowLeft'});
    soft('B');
    expect(read().channels.tx[99]).toBe(0);
    expect(read().values.txFrequency).toBe(120475);
  });
  it('edits the RX RSSI level with unit-specific controls, returning through the menu', () => {
    const { read } = mount();
    const key = (letter: string) => fireEvent.click(button(new RegExp(`^RX ${letter} ·`)));
    const rx = within(screen.getByRole('group', { name: 'RX display' }));
    const open = (name: string, steps: number) => {
      for (let i = 0; i < steps; i++) key('B');
      expect(rx.getByText(name).closest('[aria-current=true]')).not.toBeNull();
      key('C');
    };
    key('A');
    open('Rx config', 2);
    open('Squelch', 2);
    open('RSSI SQ level', 3);
    expect(rx.getByText('20 dBµV')).toBeVisible();
    const knob = button(/RX Scroll\/Select/);
    fireEvent.keyDown(knob, { key: '4' });
    fireEvent.keyDown(knob, { key: 'ArrowRight' });
    expect(rx.getByText('21 dBµV')).toBeVisible();
    expect(read().values.rssiThreshold).toBe(20);
    key('C');
    expect(read().values.rssiThreshold).toBe(21);
    expect(read().stored.rssiThreshold).toBe(20);
    for (const steps of [3, 2, 2]) {
      for (let i = 0; i < steps; i++) key('A');
      expect(rx.getByText('...').closest('[aria-current=true]')).not.toBeNull();
      key('C');
    }
    expect(rx.getByText('Menu')).toBeVisible();
    expect(read().stored.rssiThreshold).toBe(21);
  });
});

it('projects each accessible catalog value to a menu, quick view or direct key only at its level', () => {
  const collect = (node: Entry): string[] => [
    ...(node.param ? [node.param.key] : []), ...(node.list ?? []).flatMap(collect),
  ];
  for (const unit of ['tx', 'rx'] as const) for (const [index, level] of levels.entries()) {
    const state = initial({ values: { [unit + 'Level']: level } });
    const radio = { state, unit, view: snapshot(state), send: vi.fn(), lang: 'vi' as const };
    const controls = [...collect(menu(radio)), ...quickKeys(radio), unit + 'Level', ...(unit === 'rx' ? ['squelch'] : [])];
    const keys = params.filter(p => p.unit === unit && p.level <= index).map(p => p.key);
    expect(controls.filter(k => k !== 'store' && k !== 'recall').sort()).toEqual(keys.sort());
  }
});

it('accepts a short exercise PIN without inserting leading zeros or exposing it in the live region', () => {
  const { read } = mount(initial({ values: { txLevel: 'Restricted' }, pin: '27' }));
  soft('A'); openTx('Access menu'); openTx('Menu PIN code');
  enterCode('27');
  expect(tx().getByRole('group', { name: 'TX display' })).not.toHaveTextContent('27');
  select(); cw(1); select();
  expect(read().values.txLevel).toBe('Operator');
  expect(read().events.some(e => 'pin' in e.command)).toBe(false);
});
