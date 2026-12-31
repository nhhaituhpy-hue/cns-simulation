import { expect, test } from 'vitest';
import * as vsat from '../../src/modules/operations/vsat/engine';

test('catalog initializes every TST setpoint and validates type, range, step and neutral addressing', () => {
  const state = vsat.initial();
  expect(state.values).toMatchObject({ txFreq: 1200, profile: 'Star', carrier: true, azimuth: 180 });
  expect(Object.keys(state.values)).toHaveLength(vsat.params.length);
  for (const p of vsat.params) {
    expect(vsat.validValue(p.key, p.default), p.key).toBe(true);
    expect(vsat.validValue(p.key, null), p.key).toBe(false);
    if (p.max !== undefined) expect(vsat.validValue(p.key, p.max + 1)).toBe(false);
  }
  expect(vsat.validValue('timeslot', 1.2)).toBe(false);
  expect(vsat.validValue('carrier', 'true')).toBe(false);
  expect(vsat.validValue('ip', '10.2.3.4')).toBe(false);
  expect(vsat.validValue('txFreq', NaN)).toBe(false);
  expect(vsat.validValue('toString', true)).toBe(false);
  expect(vsat.initial({ values: { gain: 61 } }).stored.gain).toBe(61);
});

const view = (o: vsat.Options = {}) => vsat.snapshot(vsat.initial(o));
test('SCPC carries E1 in both directions, not IP/TDM; installed spare and management use independent paths', () => {
  const s = view();
  expect(s).toMatchObject({
    tx: true,
    rx: true,
    lock: true,
    sync: true,
    service: true,
    e1Sync: true,
    stopTx: '',
    stopRx: '',
    burst: false,
    throughput: 2048,
    loss: 0,
    alarms: [],
  });
  expect(s.paths.tx).toEqual([
    'service',
    'e1',
    'card',
    'mp',
    'cdm',
    'ifTx',
    'buc',
    'feed',
    'antenna',
    'carrier',
    'satellite',
    'hub',
  ]);
  expect(s.paths.rx).toContain('lnb');
  expect(s.paths.rx).not.toContain('buc');
  expect(s.ebNo).toBeGreaterThan(6);
  expect(s.management.cdm).toBe(true);
  expect(view({ faults: { celMain: true, tdm: true, tdma: true }, connections: { lan1: false } }).service).toBe(
    true,
  );
  for (const [o, id] of [
    [{ connections: { e1: false } }, 'e1'],
    [{ faults: { mpCard: true } }, 'card'],
    [{ values: { crossConnect: false } }, 'mp'],
    [{ values: { timeslot: 2 } }, 'mp'],
    [{ values: { clock: 'External' } }, 'mp'],
    [{ faults: { e1Sync: true } }, 'e1'],
    [{ values: { interface: 'Serial' }, connections: { serial: false } }, 'e1'],
  ] as const) {
    expect(view(o)).toMatchObject({ stopTx: id, stopRx: id, tx: true, lock: true, service: false, loss: 100 });
  }
  expect(view({ values: { interface: 'Serial' }, connections: { e1: false } }).service).toBe(true);
});

const act = (s: vsat.State, ...actions: vsat.Command[]) => actions.reduce(vsat.transition, s);
const set = (key: string, value: vsat.Value, source: vsat.Source = 'front'): vsat.Command => ({
  type: 'set',
  key,
  source,
  value,
});
const tick = (ms: number): vsat.Command => ({ type: 'tick', source: 'system', ms });
const cable = (key: string, value: boolean): vsat.Command => ({ type: 'connect', key, value, source: 'rear' });
const fault = (key: string, value = true): vsat.Command => ({ type: 'fault', key, value, source: 'trainer' });
const session = (key: string, value: string, source: vsat.Source = 'web'): vsat.Command => ({
  type: 'access',
  key,
  value,
  source,
});
const last = (s: vsat.State) => s.events[s.events.length - 1];
test('Apply is immutable, scoped and logged on both outcomes; ticks only advance simulation time', () => {
  const s = vsat.initial({ allowed: ['carrier', 'ifRx', 'rain'], runId: 'r', scenarioId: 'a' });
  const saved = JSON.stringify(s);
  const a = act(s, tick(100), { type: 'inspect', key: 'service', source: 'diagram' }, set('carrier', false));
  expect(JSON.stringify(s)).toEqual(saved);
  expect(a.values.carrier).toBe(false);
  expect(a.stored.carrier).toBe(true);
  expect(a.events[0].accepted).toBe(true);
  expect(last(a)).toMatchObject({
    seq: 2,
    accepted: true,
    at: 100,
    runId: 'r',
    scenarioId: 'a',
    before: true,
    after: false,
  });
  const b = act(
    a,
    set('carrier', 'off'),
    set('txFreq', 1300),
    set('carrier', true, 'trainer'),
    fault('snmp'),
    set('rain', 4),
    set('rain', 4, 'trainer'),
    cable('e1', false),
    { type: 'save', key: 'cdm', source: 'front' },
    set('carrier', true, 'system'),
    { type: 'inspect', key: '__proto__', source: 'diagram' },
  );
  expect(b.events.slice(2)).toHaveLength(10);
  expect(b.events.slice(2).every((e) => !e.accepted && vsat.reasonText(e.reason, 'vi'))).toBe(true);
  expect(b.values).toEqual(a.values);
  expect(b.faults).toEqual(a.faults);
  expect(act(b, cable('ifRx', false)).connections.ifRx).toBe(false);
  expect(act(b, tick(-1)).now).toBe(100);
  expect(act(vsat.initial(), set('rain', 8, 'trainer')).values.rain).toBe(8);
  expect(last(act(vsat.initial(), { type: 'fault', key: 'snmp', value: true, source: 'front' })).accepted).toBe(
    false,
  );
});

test('independent SCPC uplink/downlink gates, IF faults and LPOD protection boundaries', () => {
  for (const values of Array.of<vsat.Values>(
    { txFreq: 1300 },
    { carrier: false },
    { txPower: -39 },
    { gain: 50 },
    { attenuation: 20 },
  )) {
    expect(view({ values })).toMatchObject({ tx: false, rx: true, service: false });
  }
  for (const values of Array.of<vsat.Values>({ rxFreq: 1500 }, { lnbPower: false }, { drift: 50 })) {
    expect(view({ values })).toMatchObject({ tx: true, lock: false, service: false });
  }
  for (const values of Array.of<vsat.Values>(
    { symbolRate: 2047 },
    { dataRate: 2047 },
    { modulation: 'BPSK' },
    { fec: '3/4' },
    { rollOff: 20 },
  )) {
    expect(view({ values })).toMatchObject({ tx: false, lock: false });
  }
  expect(view({ values: { mute: true } })).toMatchObject({ stopTx: 'buc', stopRx: '', current: 1, txPower: 0 });
  expect(view({ values: { temperature: 90 } }).tx).toBe(true);
  expect(view({ values: { temperature: 91 } })).toMatchObject({ tx: false, rx: true, current: 1 });
  expect(view({ values: { temperature: 96 } }).current).toBe(0);
  expect(view({ faults: { bucCurrent: true } })).toMatchObject({ tx: false, stopTx: 'buc' });
  expect(view({ faults: { lnbDrift: true } })).toMatchObject({ tx: true, stopRx: 'lnb' });
  expect(view({ connections: { ifRx: false } })).toMatchObject({ tx: true, stopRx: 'ifRx' });
  expect(view({ connections: { ifTx: false } })).toMatchObject({ rx: true, stopTx: 'ifTx' });
  for (const id of ['ifShort', 'ifSwap', 'ifLoss']) {
    expect(view({ faults: { [id]: true } })).toMatchObject({ stopTx: 'ifTx', stopRx: 'ifRx', service: false });
  }
  expect(view({ connections: { antenna: false } })).toMatchObject({ stopTx: 'antenna', stopRx: 'antenna' });
  expect(view({ faults: { hub: true } })).toMatchObject({ stopTx: 'hub', stopRx: 'hub' });
  expect(view({ values: { lnbPower: false, cdmClock: 'Loop' } }).tx).toBe(false);
});

test('GEO link budget separates pointing, thermal, interference, bandwidth and bounded closed-loop correction', () => {
  const ref = view();
  const rain = view({ values: { rain: 6 } });
  const corrected = view({ values: { rain: 6, aupc: true } });
  expect(rain.margin).toBe(0);
  expect(rain.lock).toBe(true);
  expect(rain.loss).toBeGreaterThan(0);
  expect(corrected).toMatchObject({ boost: 3, txPower: 43, margin: 3, loss: 0 });
  expect(corrected.ebNo).toBeGreaterThan(rain.ebNo);
  expect(corrected.rxLevel).toBe(rain.rxLevel);
  expect(view({ values: { rain: 7 } }).lock).toBe(false);
  expect(view({ values: { rain: 20, aupc: true } })).toMatchObject({ lock: false, boost: 0 });
  expect(view({ values: { rain: 4, txPower: -17, aupc: true } }).txPower).toBeLessThanOrEqual(44);
  expect(view({ values: { azimuth: 184 } })).toMatchObject({
    lock: false,
    stopRx: 'antenna',
    stopTx: 'antenna',
  });
  expect(view({ values: { elevation: 46 } }).cn).toBeLessThan(ref.cn);
  expect(view({ values: { polarization: 'V' } }).lock).toBe(false);
  expect(view({ values: { interference: 10 } })).toMatchObject({ lock: false, stopRx: 'carrier' });
  expect(view({ values: { rollOff: 20 } }).cn).toBeGreaterThan(ref.cn);
  expect(view({ values: { symbolRate: 2200 } }).esNo).toBeLessThan(ref.esNo);
  expect(view({ values: { dataRate: 4096 } }).ebNo).toBeLessThan(ref.ebNo);
  expect(view({ values: { temperature: 80 } }).margin).toBeLessThan(ref.margin);
  expect(view({ values: { lnbPower: false } }).rxLevel).toBeLessThan(-100);
});

const tdma = (values: vsat.Values = {}, options: vsat.Options = {}) =>
  view({ chain: 'tdma', values, ...options });
test('CEL follows hub timing and selected IF; payload faults spare the TDM lock, with no CDM dependence', () => {
  const s = tdma(
    { carrier: false, dataRate: 500, rollOff: 10, symbolRate: 400, txPower: 0, modulation: 'BPSK' },
    { connections: { mpPower: false, cdmPower: false, e1: false }, faults: { mpCard: true } },
  );
  expect(s).toMatchObject({
    lock: true,
    sync: true,
    service: true,
    burst: true,
    throughput: 1024,
    txPower: 40,
    alarms: [],
  });
  expect(s.paths.tx.slice(0, 3)).toEqual(['lan', 'switch', 'cel']);
  expect(s.paths.rx.slice(-3)).toEqual(['cel', 'switch', 'lan']);
  expect(s.paths.tx).not.toContain('cdm');
  expect(tdma({ profile: 'Mesh' })).toMatchObject({ sync: false, service: false, burst: false });
  expect(tdma({ profile: 'Mesh', meshHub: true }).paths.tx).toContain('remote');
  expect(tdma({ profile: 'Mesh', meshHub: true }, { faults: { remote: true } }).service).toBe(false);
  expect(tdma({ tdmaSync: false })).toMatchObject({ rx: true, tx: false, sync: false, burst: false });
  expect(tdma({ modulator: false })).toMatchObject({ rx: true, tx: false, burst: false });
  expect(tdma({ outroute: 1510 })).toMatchObject({ rx: false, tx: false, stopRx: 'cel' });
  expect(tdma({}, { faults: { tdm: true } })).toMatchObject({ lock: false, sync: false, burst: false });
  expect(tdma({}, { faults: { tdma: true } })).toMatchObject({ lock: true, sync: false, burst: false });
  expect(tdma({}, { connections: { lan1: false } })).toMatchObject({
    lock: true,
    service: false,
    stopTx: 'lan',
  });
  expect(tdma({ rxInput: 'RX2' }, { connections: { ifRx: false } })).toMatchObject({
    lock: true,
    service: true,
    rx1: false,
    rx2: true,
  });
  expect(tdma({ rxInput: 'RX2' }, { faults: { rx2: true } })).toMatchObject({ lock: false, service: false });
  for (const values of Array.of<vsat.Values>({ routing: false }, { ip: '192.0.2.12' }, { vlan: 101 })) {
    expect(tdma(values)).toMatchObject({ lock: true, service: false, burst: false, stopTx: 'cel' });
  }
});

test('independent AC/DC/UPS, boot interval, save/restore and loss of unsaved configuration on a real power cycle', () => {
  const reboot: vsat.Command = { type: 'reboot', key: 'cdm', source: 'front' };
  const save: vsat.Command = { ...reboot, type: 'save' };
  const restore: vsat.Command = { ...reboot, type: 'restore' };
  const s = act(vsat.initial(), set('carrier', false), set('timeslot', 2), save, set('carrier', true));
  expect(s.stored).toMatchObject({ carrier: false, timeslot: 1 });
  expect(act(s, restore).values).toMatchObject({ carrier: false, timeslot: 2 });
  const boot = act(s, reboot);
  expect(vsat.snapshot(boot).power.cdm).toBe(false);
  expect(last(act(boot, set('carrier', true))).accepted).toBe(false);
  expect(vsat.snapshot(act(boot, tick(2999))).power.cdm).toBe(false);
  expect(vsat.snapshot(act(boot, tick(3000))).power.cdm).toBe(true);
  expect(act(boot, tick(3000)).values).toMatchObject({ carrier: false, timeslot: 2 });
  const battery = act(s, cable('ac', false), fault('dc'));
  expect(vsat.snapshot(battery).power).toMatchObject({ ac: false, dc: false, ups: true, cdm: true });
  expect(battery.values.carrier).toBe(true);
  const dead = act(battery, fault('ups'));
  expect(vsat.snapshot(dead).power).toMatchObject({
    cdm: false,
    mp: false,
    cel: false,
    buc: false,
    lnb: false,
  });
  expect(vsat.snapshot(dead).service).toBe(false);
  expect(last(act(dead, set('timeslot', 3))).accepted).toBe(false);
  expect(last(act(dead, set('temperature', 70, 'trainer'))).accepted).toBe(true);
  const back = act(dead, cable('ac', true));
  expect(vsat.snapshot(back).power.cdm).toBe(false);
  expect(act(back, tick(3000)).values).toMatchObject({ carrier: false, timeslot: 1 });
  expect(act(back, tick(3000))).toEqual(act(back, tick(1), tick(2999)));
  const offline = vsat.initial({ chain: 'tdma', connections: { celPower: false } });
  expect(vsat.snapshot(act(offline, cable('celPower', true), tick(3000))).service).toBe(true);
  expect(last(act(vsat.initial({ values: { lnbPower: false } }), set('lnbPower', true))).accepted).toBe(true);
});

test('hardware path selection, isolation, auto transfer and manual recovery work on every protected unit', () => {
  for (const key of ['cdm', 'buc', 'cel']) {
    const start = vsat.initial({ chain: key === 'cel' ? 'tdma' : 'scpc' });
    const sw: vsat.Command = { type: 'switch', key, source: 'diagram' };
    const selected = act(start, sw);
    expect(last(selected)).toMatchObject({ before: false, after: true, accepted: true });
    expect(vsat.snapshot(selected).backup[key]).toBe(true);
    expect(vsat.snapshot(act(selected, sw)).backup[key]).toBe(false);
    const main = fault(key + 'Main'),
      spare = fault(key + 'Standby');
    const auto = act(start, main);
    expect(vsat.snapshot(auto).backup[key]).toBe(true);
    expect(vsat.snapshot(auto).service).toBe(true);
    expect(last(act(auto, sw)).accepted).toBe(false);
    expect(vsat.snapshot(act(auto, spare)).service).toBe(false);
    expect(vsat.snapshot(act(selected, spare)).backup[key]).toBe(false);
    expect(last(act(start, spare, sw)).accepted).toBe(false);
    const failed = act(start, fault('failover'), main);
    expect(vsat.snapshot(failed).service).toBe(false);
    expect(vsat.snapshot(act(failed, sw)).service).toBe(true);
    expect(last(act(start, cable('select', false), main, sw)).accepted).toBe(false);
  }
});

test('authenticated protocol writes require reachability and control; disconnects never imply RF loss', () => {
  for (const source of ['snmp', 'telnet', 'web', 'nms'] as const) {
    const unit = source === 'nms' ? 'nms' : 'cdm';
    const change = set('carrier', false, source);
    const start = vsat.initial();
    expect(last(act(start, change)).accepted).toBe(false);
    const reading = act(start, session(unit, 'view', source));
    expect(reading.access[unit]).toBe('view');
    expect(last(act(reading, change)).accepted).toBe(false);
    expect(last(act(reading, { type: 'save', source, key: 'cdm' })).accepted).toBe(false);
    const control = act(reading, session(unit, 'control', source));
    expect(act(control, change).values.carrier).toBe(false);
    const blocked = act(control, fault(source === 'nms' ? 'snmp' : source));
    expect(last(act(blocked, change)).accepted).toBe(false);
    expect(vsat.snapshot(blocked).service).toBe(true);
    const unplug = act(control, cable('management', false));
    expect(vsat.snapshot(unplug).management.cdm).toBe(false);
    expect(vsat.snapshot(unplug).service).toBe(true);
    expect(last(act(unplug, change)).accepted).toBe(false);
    expect(last(act(unplug, session(unit, 'off', source))).accepted).toBe(true);
    expect(last(act(unplug, set('carrier', false))).accepted).toBe(true);
  }
  const snmpOut = act(vsat.initial(), fault('snmp'), session('cdm', 'control'));
  expect(last(act(snmpOut, set('lnbPower', false, 'web'))).accepted).toBe(true);
  expect(last(act(snmpOut, set('mute', true, 'web'))).accepted).toBe(false);
  expect(last(act(snmpOut, set('azimuth', 190, 'web'))).accepted).toBe(false);
  expect(act(snmpOut, { type: 'reboot', key: 'cdm', source: 'web' }).access.cdm).toBe('off');
  const cfg = act(vsat.initial(), session('cdm', 'control'), cable('cdmPower', false));
  expect(cfg.access.cdm).toBe('off');
  expect(vsat.snapshot(cfg).management.cdm).toBe(false);
  expect(tdma({}, { connections: { lan2: false } })).toMatchObject({
    service: true,
    management: { cel: false },
  });
});

test('RADview alarm lifecycle: acknowledge never repairs, reject active clear, retain resolved until clear, no stale ack', () => {
  const s = act(vsat.initial({ allowed: ['e1'] }), cable('e1', false));
  const alarm = vsat.snapshot(s).alarms.find((a) => a.unit === 'e1');
  expect(alarm).toMatchObject({ severity: 'major', ack: false });
  const ack: vsat.Command = { source: 'nms', type: 'ack', key: alarm?.id };
  const clear: vsat.Command = { ...ack, type: 'clear' };
  expect(last(act(s, ack)).accepted).toBe(false);
  const a = act(s, session('nms', 'control', 'nms'), ack);
  expect(last(a).accepted).toBe(true);
  expect(vsat.snapshot(a).alarms).toContainEqual({ ...alarm, ack: true });
  expect(vsat.snapshot(a).service).toBe(false);
  expect(last(act(a, clear)).accepted).toBe(false);
  const fixed = act(a, cable('e1', true));
  expect(vsat.snapshot(fixed).alarms).toEqual([]);
  expect(fixed.history).toContainEqual({ ...alarm, ack: true });
  expect(act(fixed, clear).history).toEqual([]);
  expect(vsat.snapshot(act(fixed, cable('e1', false))).alarms).toContainEqual(alarm);
  const boot = act(vsat.initial(), { type: 'reboot', source: 'front', key: 'mp' });
  const single = act(boot, tick(3001));
  expect(single.history.some((a) => a.unit === 'mp')).toBe(true);
  expect(single).toEqual(act(boot, tick(1500), tick(1501)));
});

test('TLC power, ACM fallback and slot grants respond to fade, load, priority and shaping independently', () => {
  const fixed = tdma({ rain: 8, acm: false, tlc: false });
  const acm = tdma({ rain: 8, tlc: false });
  expect(fixed.lock).toBe(false);
  expect(acm.service).toBe(true);
  expect(acm.modcod).not.toBe(fixed.modcod);
  expect(acm.capacity).toBeLessThan(tdma().capacity);
  expect(tdma({ rain: 4, tlc: true }).txPower).toBeGreaterThan(tdma({ rain: 4, tlc: false }).txPower);
  expect(tdma({ rain: 30 })).toMatchObject({ sync: false, boost: 0, service: false, burst: false });
  const congested = tdma({ load: 4096, mir: 1024 });
  expect(congested).toMatchObject({ throughput: 1024, loss: 75, service: true });
  expect(congested.queue).toBeGreaterThan(0);
  expect(congested.latency).toBeGreaterThan(tdma().latency);
  expect(tdma({ load: 4096, mir: 1024, cir: 1024 }).latency).toBeLessThan(congested.latency);
  expect(tdma({ mir: 0 })).toMatchObject({ burst: false, service: false, loss: 100, throughput: 0 });
  expect(tdma({ cir: 2049, mir: 2048 })).toMatchObject({ burst: false, service: false, lock: true });
  expect(tdma({ load: 0 })).toMatchObject({ burst: false, throughput: 0, allocated: 0, loss: 0 });
  const state = vsat.initial({ chain: 'tdma' });
  const schedule = [0, 200, 400, 600, 800, 1000].map((ms) => vsat.snapshot(act(state, tick(ms))));
  expect(schedule.map((v) => v.burst)).toEqual([true, true, false, false, false, true]);
  expect(schedule.every((v) => v.allocated === 2 && v.throughput === 1024 && v.service)).toBe(true);
  expect(schedule.map((v) => v.slot)).toEqual([0, 1, 2, 3, 4, 0]);
});

test('fault and safety annunciation traces to an installed node, with bilingual text and a source page', () => {
  for (const key of vsat.faultIds) {
    const chain = ['rx1', 'rx2', 'tdm', 'tdma', 'celMain', 'celStandby', 'remote'].includes(key)
      ? 'tdma'
      : 'scpc';
    const v = view({
      chain,
      faults: { [key]: true },
      values: key === 'remote' ? { profile: 'Mesh', meshHub: true } : key === 'rx2' ? { rxInput: 'RX2' } : {},
    });
    expect(v.alarms.length, key).toBeGreaterThan(0);
    for (const a of v.alarms) {
      expect(vsat.nodeIds).toContain(a.unit);
      expect(a.page).toBeGreaterThan(0);
      expect(a.vi).not.toEqual(a.title);
    }
    expect(new Set(v.alarms.map((a) => a.id)).size).toBe(v.alarms.length);
  }
  expect(view({ values: { maintenance: true } }).alarms).toContainEqual(
    expect.objectContaining({ id: 'rf-safety', severity: 'critical' }),
  );
  expect(view({ values: { maintenance: true, carrier: false } }).alarms.map((a) => a.id)).not.toContain(
    'rf-safety',
  );
  expect(view({ values: { txPower: -10 } }).alarms.map((a) => a.id)).toContain('overdrive');
  expect(view({ values: { crossConnect: false } }).alarms.map((a) => a.unit)).toContain('mp');
  expect(view({ faults: { bucHot: true } }).alarms.map((a) => a.unit)).toContain('buc');
  expect(view({ values: { txFreq: 1300 } }).alarms.map((a) => a.unit)).toContain('cdm');
  expect(tdma({ vlan: 101 }).alarms.map((a) => a.unit)).toContain('cel');
  expect(tdma({ load: 4096 }).alarms.map((a) => a.id)).toContain('queue');
  expect(view({ faults: { snmp: true } })).toMatchObject({ service: true, alarms: [{ unit: 'nms' }] });
  expect(view({ values: { rain: 6, aupc: true } }).alarms).toEqual([]);
});

test('hardware roles do not confer RADview ACK or clear rights', () => {
  const state = act(vsat.initial(), set('lnbPower', false), session('buc', 'control'));
  const ack: vsat.Command = { type: 'ack', source: 'web', key: 'lnb-power' };
  expect(last(act(state, ack)).accepted).toBe(false);
  const a = act(state, session('cdm', 'control'), ack);
  expect(last(a).accepted).toBe(false);
  expect(last(act(state, { ...ack, source: 'front' })).accepted).toBe(false);
  const fixed = act(a, set('lnbPower', true), { ...ack, type: 'clear' });
  expect(last(fixed).accepted).toBe(false);
  expect(fixed.history.some((alarm) => alarm.id === ack.key)).toBe(true);
  expect(last(act(fixed, { ...ack, key: 'made-up' })).accepted).toBe(false);
});

test('UHP queue is capped at 1000 packets; disabled management sessions cannot linger after a complete outage', () => {
  expect(tdma({ load: 32768 }).queue).toBe(1000);
  const off = act(
    vsat.initial(),
    session('nms', 'control', 'nms'),
    session('cdm', 'control'),
    fault('ac'),
    fault('dc'),
    fault('ups'),
  );
  expect(Object.values(off.access).every((v) => v === 'off')).toBe(true);
  expect(vsat.snapshot(off).stopRx).toBe('cdm');
  const dead = view({ connections: { cdmPower: false } });
  expect(dead).toMatchObject({ stopTx: 'cdm', stopRx: 'cdm', rx1: false, power: { lnb: false } });
  expect(view({ connections: { mpPower: false } })).toMatchObject({ stopTx: 'mp', stopRx: 'mp' });
  expect(tdma({}, { connections: { celPower: false } })).toMatchObject({
    stopTx: 'cel',
    stopRx: 'cel',
    rx1: false,
    rx2: false,
  });
  expect(view({ faults: { ifLoss: true } }).power.lnb).toBe(true);
});

test('the TST installation exposes linked cable endpoints, device parameters and protection state from the same snapshot', () => {
  for (const chain of ['scpc', 'tdma'] as const) {
    const state = vsat.initial({ chain });
    const station = vsat.stationObjects(state);
    const view = vsat.snapshot(state);
    for (const id of new Set([...view.paths.tx, ...view.paths.rx])) {
      expect(station[id].id).toBe(id);
      expect(station[id].alarms).toEqual([]);
      expect(station[id].connectedTo.length).toBeGreaterThan(0);
    }
    expect(station.cdm.parameters).toContain('txFreq');
    expect(station.cel.parameters).toContain('tdmaSync');
    expect(station.cdm.active).toBe(chain === 'scpc');
    expect(station.cel.active).toBe(chain === 'tdma');
    for (const key of vsat.connectors) {
      const cable = vsat.cableFor(state, key);
      expect(cable?.connected).toBe(true);
      expect(cable?.ends.every((id) => station[id])).toBe(true);
      expect(
        vsat.cableFor(act(state, { type: 'connect', key, source: 'rear', value: false }), key)?.connected,
      ).toBe(false);
    }
    expect(vsat.cableFor(state, 'toString')).toBeNull();
    const alarm = vsat.stationObjects(act(state, fault('bucMain'))).buc;
    expect(alarm.backup).toBe(true);
    expect(alarm.alarms.map((a) => a.id)).toContain('buc-main');
    expect(station.buc.alarms).toEqual([]);
  }
});

test('automatic protection logs actual routing change once, never confuses it with operator action', () => {
  const s = act(vsat.initial(), tick(350), fault('cdmMain'));
  expect(s.events).toHaveLength(1);
  expect(last(s)).toMatchObject({ reason: 'toStandby', at: 350, accepted: true, command: { type: 'fault' } });
  expect(vsat.reasonText(last(s).reason, 'vi')).toContain('dự phòng');
  expect(last(act(s, fault('cdmMain'))).reason).toBe('ok');
  expect(last(act(s, fault('cdmMain', false))).reason).toBe('toMain');
  expect(last(act(vsat.initial(), fault('celMain'))).reason).toBe('ok');
  const switchable = vsat.initial({
    allowed: ['select'],
    connections: { select: false },
    faults: { bucMain: true },
  });
  const auto = act(switchable, cable('select', true));
  expect(last(auto)).toMatchObject({
    reason: 'toStandby',
    command: { type: 'connect' },
    before: false,
    after: true,
  });
  expect(vsat.snapshot(auto).backup.buc).toBe(true);
});

test('new SCPC AUPC request waits for feedback, follows PDF 497 cadence, and drops to nominal on unlock', () => {
  const start = vsat.initial({ values: { rain: 5 } });
  const arm = act(start, set('aupc', true));
  expect(vsat.snapshot(arm).boost).toBe(0);
  expect(vsat.snapshot(act(arm, tick(3999))).boost).toBe(0);
  expect(vsat.snapshot(act(arm, tick(4000))).boost).toBe(2.4);
  const settled = act(arm, tick(16000));
  expect(vsat.snapshot(settled).boost).toBe(3);
  expect(settled).toEqual(act(arm, tick(1000), tick(4000), tick(11000)));
  expect(settled.history.some((a) => a.id === 'margin')).toBe(true);
  const unlocked = act(settled, cable('ifRx', false));
  expect(vsat.snapshot(unlocked).boost).toBe(0);
  expect(vsat.snapshot(act(unlocked, cable('ifRx', true))).boost).toBe(0);
  expect(vsat.snapshot(act(settled, set('carrier', false))).boost).toBe(0);
  expect(vsat.snapshot(act(settled, set('aupc', false))).txPower).toBe(40);
  expect(tdma({ rain: 6, gain: 62 }).txPower).toBeLessThanOrEqual(43);
  expect(tdma({ rain: 6, gain: 62 }).boost).toBe(1);
});

test('inspection accepts all exposed measurements, and malformed requests never put free text or non-finite values into evidence', () => {
  const first = vsat.initial();
  for (const [key, reading] of Object.entries(vsat.snapshot(first))) {
    if (['number', 'boolean'].includes(typeof reading)) {
      expect(last(act(first, { type: 'inspect', source: 'diagram', key })).accepted, key).toBe(true);
    }
  }
  const invalid = act(
    first,
    set('ip', 'not-a-TST-address'),
    set('txFreq', Infinity),
    set('site', 'unexpected-text'),
    { ...set('txPower', -21), extra: 'foreign-field' } as vsat.Command,
  );
  expect(invalid.values).toEqual(first.values);
  expect(invalid.events.every((e) => !e.accepted)).toBe(true);
  expect(JSON.stringify(invalid)).not.toMatch(/not-a-TST-address|unexpected-text|foreign-field/);
  expect(JSON.parse(JSON.stringify(invalid))).toEqual(invalid);
  expect(last(act(first, set('txPower', 45))).command.value).toBe(45);
});

test('no false power, traffic or payload mismatch indication for a powered-off or mistuned CEL', () => {
  const down = tdma({}, { connections: { celPower: false } });
  expect(down.queue).toBe(0);
  expect(down.alarms.map((a) => a.id)).toEqual(['cel-offline']);
  const wrongRoute = tdma({ routing: false });
  expect(wrongRoute.tx).toBe(true);
  expect(wrongRoute.alarms.map((a) => a.id)).toEqual(['routing']);
  const locked = tdma({ outroute: 1500.01 });
  expect(locked.lock).toBe(true);
  expect(tdma({ outroute: 1500.011 }).lock).toBe(false);
  expect(view({ values: { rxFreq: 1399.99 } }).lock).toBe(true);
  expect(view({ values: { rxFreq: 1400.0101 } }).lock).toBe(false);
  expect(view({ values: { txFreq: 1200.0101 } }).tx).toBe(false);
  expect(tdma({ load: 4096 }, { connections: { lan1: false } }).queue).toBe(0);
});
