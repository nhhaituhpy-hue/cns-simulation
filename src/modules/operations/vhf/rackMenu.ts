import { frequency, levels, params, type Alarm, type Param, type Unit, type Value } from './engine';
import type { RadioProps } from './RackControls';

export const model = { rx: 'RA-7203', tx: 'TA-7650' };
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
export const cycle = (i: number, size: number) => ((i % size) + size) % size;
export const mhz = (v: Value) => Number(v) ? (Number(v) / 1000).toFixed(3) : '—';
export const ch = (n: number) => `CH ${String(n).padStart(2, '0')}`;
export const byKey = (key: string) => params.find(p => p.key === key);
export const rank = (radio: RadioProps) => levels.indexOf(String(radio.state.values[radio.unit + 'Level']));
export const status = (v: Value) => typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v);
export const isIP = (p: Param) => typeof p.default === 'string' && !p.options;
export function valueText(p: Param, v: Value) {
  if (p.key.endsWith('Main')) return v ? 'Main' : 'Norm';
  if (p.key === 'secure' || p.key === 'rxSecure') return ['Disabled', 'No SNMPv1/TCP/HTTP', 'No SNMPv1', 'On+SIP'][Number(v)];
  return `${status(v)}${p.suffix ? ` ${p.suffix}` : ''}`;
}

// Mixed-mode designators are not a uniform 5 kHz grid (§11.1.1).
export function adjust(p: Param, value: Value, amount: number, digit: number): Value {
  if (p.options) return p.options[cycle(p.options.indexOf(value) + amount, p.options.length)];
  if (typeof value === 'boolean') return Math.abs(amount) % 2 ? !value : value;
  if (isIP(p)) {
    const octets = String(value).split('.');
    octets[digit] = String(clamp(Number(octets[digit]) + amount, 0, 255));
    return octets.join('.');
  }
  const min = p.min ?? 0, max = p.max ?? 0;
  if (p.key.endsWith('Frequency')) {
    let n = Number(value);
    const step = Math.sign(amount) * [10000, 1000, 100, 10, 5][digit];
    for (let k = 0; k < Math.min(Math.abs(amount), 4000); k++) {
      let next = n + step;
      if (!frequency(next)) next += Math.sign(amount) * 5;
      if (!frequency(next)) break;
      n = next;
    }
    return n;
  }
  return clamp(Number((Number(value) + amount * (p.step ?? 1)).toFixed(6)), min, max);
}

export function quickKeys(radio: RadioProps) {
  const u = radio.unit;
  const tuning = !radio.state.values[u + 'Single'];
  return [
    ...(tuning ? ['recall'] : []), ...(u === 'rx' ? ['speakerVolume'] : []), u + 'Volume',
    ...(rank(radio) >= 1 && tuning ? [u + 'Frequency', 'store'] : []), u + 'Brightness',
  ];
}

export type Entry = { label: string; list?: Entry[]; param?: Param; info?: string; alarm?: Alarm; pin?: boolean };
const list = (label: string, items: Entry[]): Entry => ({ label, list: items });
const info = (label: string, value: Value, suffix = ''): Entry => ({ label, info: status(value) + suffix });
const groups: Record<string, string> = {
  snThreshold: 'Squelch', rssiThreshold: 'Squelch', sqOut: 'Squelch', rxBusy: 'Squelch',
  muteOnTx: 'Audio', muteMode: 'Audio', muteLevel: 'Audio', muteDelay: 'Audio',
  txPullUp: 'Alarm config', rxPullUp: 'Alarm config', txPolarity: 'Alarm config', rxPolarity: 'Alarm config',
  txAcAlarm: 'Alarm config', rxAcAlarm: 'Alarm config', dualLan: 'LAN', lan1Enabled: 'LAN', lan2Enabled: 'LAN',
  maxSessions: 'LAN', sipEnabled: 'LAN', trapInterval: 'LAN', jitterBuffer: 'RTP', recorder: 'RTP',
};
const order = ['AM', 'Audio', 'Keying', 'Squelch', 'Monitor', 'Repeater', 'Calibrate', 'IO', 'Preset'];
function catalog(u: Unit, level: number, group: string) {
  const rows: Entry[] = [];
  for (const p of params.filter(x => x.unit === u && x.level <= level && x.group === group)) {
    const split = p.label.split(' / ');
    const sub = groups[p.key] ?? (split.length > 1 ? split[0] : undefined);
    const field = { label: split.at(-1) ?? p.label, param: p };
    if (sub) {
      let folder = rows.find(x => x.label === sub && x.list);
      if (!folder) { folder = list(sub, []); rows.push(folder); }
      folder.list?.push(field);
    } else rows.push(field);
  }
  if (group === 'TX config' || group === 'RX config') rows.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
  return list(group === 'RX config' ? 'Rx config' : group === 'TX config' ? 'Tx config' : group, rows);
}

function measurements({ unit: u, state: { values: v }, view: s }: RadioProps) {
  const dbm = (w: number) => w > 0 ? `${(10 * Math.log10(w * 1000)).toFixed(1)} dBm` : '—';
  const reflected = s.watts * ((s.swr - 1) / (s.swr + 1)) ** 2;
  const psu = s.psuBite;
  const rows = u === 'tx' ? [
    info('Forward', dbm(s.watts)), info('Reflected', dbm(reflected)), info('VSWR', s.measuredSwr === null ? '—' : `${s.measuredSwr}:1`), info('Modulation', s.modulation, '%'),
    info('Current', s.txCurrent, ' A'), info('PA Temp', v.temperature, ' °C'), info('LO level', v.txLoLevel, ' dBm'),
    info('DC input', s.volts, ' V'), info('−5 Volt', v.txMinus5V, ' V'),
    ...(psu ? [info('PSU Temp', v.psuTemperature, ' °C'), info('PSU Current', s.txCurrent, ' A'), info('PSU DC in', v.dcVoltage, ' V'), info('PSU DC Out', s.volts, ' V'), info('PSU ACDC', s.txSource)] : []),
  ] : [
    info('RSSI', s.signal ? `${s.measuredRssi} dBµV` : '—'), info('S/N', s.signal ? `${v.sn} dB` : '—'),
    info('Temperature', v.rxTemperature, ' °C'), info('DC current', s.rxCurrent, ' A'),
    info('LNA current', v.lnaCurrent, ' mA'), info('IF current', v.ifCurrent, ' mA'),
    info('LO level', v.rxLoLevel, ' dBm'), info('AC', s.rxSource === 'AC' ? 'Present' : 'Not present'),
  ];
  return list('Measurements', [...rows, info('12 Volt', v[u + '12V'], ' V'), info('5 Volt', v[u + '5V'], ' V'), info('3.3 Volt', v[u + '3V3'], ' V')]);
}

export function applicable({ unit, view }: Pick<RadioProps, 'unit' | 'view'>) {
  return view.alarms.filter(a => a.unit === unit || a.unit === 'system' || (unit === 'tx' && view.psuBite && a.unit === 'psu'));
}

export function menu(radio: RadioProps) {
  const { unit: u, state } = radio;
  const level = rank(radio);
  const rows: Entry[] = [];
  if (level >= 2) rows.push(catalog(u, level, 'Radio control'));
  if (level === 3) rows.push(catalog(u, level, `${u.toUpperCase()} config`), catalog(u, level, 'Interface config'));
  if (level >= 2) {
    const alarms = applicable(radio);
    const entries = (severity: Alarm['severity']) => alarms.filter(a => a.severity === severity).map(alarm => ({ label: alarm.module, alarm }));
    rows.push(list('Bite system', [list('Alarms', entries('alarm')), list('Alerts', entries('alert')), measurements(radio)]));
  }
  const f = frequency(Number(state.values[u + 'Frequency']));
  rows.push(list('Access menu', [{ label: 'Menu PIN code', pin: true }, { label: 'Access control', pin: true, info: String(state.values[u + 'Level']) }]),
    list('System info', [info('Type', model[u]), info('Frame ID', 'TST'), info('PID', `TST ${u.toUpperCase()}`), info('Location', 'TST'),
      info('SW / HW', 'TST · Simulation'), info('Uptime', Math.floor((state.now - state.started[u]) / 1000), ' s'),
      info('Carrier', f ? (f.hz / 1e6).toFixed(6) + ' MHz' : '—'), info('Bandwidth', f?.bandwidth ?? '—', ' kHz')]));
  return list('Main', rows);
}
