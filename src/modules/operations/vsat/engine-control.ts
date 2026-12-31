import { correctionMs, maxCorrections } from './engine-rf';
import { nodeIds } from './engine-topology';
import { reconcile, recordDemod } from './engine-alarms';
import { redundant, snapshot, supply } from './engine-link';
import type { Command, Event, State, Value } from './engine-types';
import { catalog, connectors, controlled, devices, faultIds, params, validValue } from './engine-catalog';

const messages = {
  ok: ['Accepted', 'Đã nhận'],
  toStandby: ['Automatic transfer to standby', 'Tự chuyển sang dự phòng'],
  toMain: ['Automatic transfer to main', 'Tự chuyển về máy chính'],
  rerouted: ['Automatic protection transfer', 'Tự chuyển nhánh bảo vệ'],
  invalid: ['Invalid command', 'Lệnh không hợp lệ'],
  value: ['Invalid value', 'Giá trị không hợp lệ'],
  denied: ['Operation not permitted', 'Thao tác không được phép'],
  offline: ['Device off or starting', 'Thiết bị tắt hoặc đang khởi động'],
  unreachable: ['Management unavailable', 'Mất kết nối quản lý'],
  session: ['Control access required', 'Cần quyền điều khiển'],
  standby: ['Alternate path unavailable', 'Nhánh thay thế không sẵn sàng'],
  active: ['Alarm condition still active', 'Nguyên nhân cảnh báo vẫn còn'],
};
type Reason = keyof typeof messages;
export function reasonText(reason: string, lang: 'vi' | 'en'): string {
  const pair = Object.hasOwn(messages, reason) ? messages[reason as Reason] : messages.invalid;
  return pair[lang === 'vi' ? 1 : 0];
}
const measurements = [
  'tx',
  'rx',
  'lock',
  'sync',
  'ebNo',
  'esNo',
  'cn',
  'margin',
  'rxLevel',
  'current',
  'throughput',
  'latency',
  'loss',
  'queue',
  'burst',
  'rainLoss',
  'pointingLoss',
  'boost',
  'capacity',
  'allocated',
  'slot',
  'modcod',
  'e1Sync',
  'rx1',
  'rx2',
];
const inspectable = new Set([...nodeIds, ...measurements, ...connectors, ...catalog.keys()]);

export const bootMs = 3000;
export function owner(s: State, unit: string) {
  return unit === 'lnb' ? (s.chain === 'scpc' ? 'cdm' : 'cel') : unit;
}
function isRemote(source: Command['source']) {
  return ['web', 'snmp', 'telnet', 'nms'].includes(source);
}
// CDM TPL is read-only under AUPC on remote M&C; keep legacy local replay unchanged.
export function manualPowerLocked(s: State, source: Command['source'], key?: string) {
  return key === 'txPower' && s.values.aupc === true && isRemote(source);
}
function remoteUnit(s: State, cmd: Command) {
  const key = cmd.key ?? '';
  if (cmd.type === 'ack' || cmd.type === 'clear') {
    const alarm = [...snapshot(s).alarms, ...s.history].find((a) => a.id === key);
    if (!alarm) return '';
    if (['ifTx', 'ifRx', 'lnb', 'carrier'].includes(alarm.unit)) return owner(s, 'lnb');
    return alarm.unit;
  }
  if (cmd.type === 'inspect' || cmd.type === 'set') {
    if (key === 'current') return 'buc';
    if (measurements.includes(key)) return s.chain === 'scpc' ? 'cdm' : 'cel';
    return owner(s, catalog.get(key)?.unit ?? key);
  }
  return key;
}
function copyUnit(s: State, unit: string, save = false) {
  const target = { ...(save ? s.stored : s.values) };
  for (const p of params) {
    if (!p.trainer && owner(s, p.unit) === unit) target[p.key] = save ? s.values[p.key] : s.stored[p.key];
  }
  return target;
}

function cycle(s: State, unit: string, starting: boolean): State {
  const access = { ...s.access, [unit]: 'off' };
  if (unit === owner(s, 'lnb')) access.lnb = 'off';
  return {
    ...s,
    values: copyUnit(s, unit),
    access,
    bootUntil: { ...s.bootUntil, [unit]: starting ? s.now + bootMs : 0 },
  };
}

function apply(s: State, cmd: Command, legacyAlarm = false): State {
  const { key = '', type, source, value } = cmd;
  // Keep numeric validation failures (learner evidence), not pasted text,
  // unknown fields or NaN/Infinity. The scenario boundary separately rejects
  // malformed command shapes and unknown IDs before replay.
  const plain = Object.keys(cmd).every((k) => ['type', 'key', 'source', 'value'].includes(k));
  const validText =
    typeof value !== 'string' ||
    (type === 'access' ? ['view', 'control', 'off'].includes(value) : type === 'set' && validValue(key, value));
  const printable =
    validText &&
    (value === undefined || typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value));
  function log(reason: Reason, patch: Partial<State> = {}, before?: Value, after?: Value): State {
    const event: Event = {
      seq: s.events.length + 1,
      at: s.now,
      command: plain && printable ? { ...cmd } : { type, source, key },
      accepted: reason === 'ok',
      reason,
      runId: s.runId,
      scenarioId: s.scenarioId,
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
    };
    return { ...s, ...patch, events: [...s.events, event] };
  }
  if (
    !plain ||
    !printable ||
    !key ||
    !['front', 'rear', 'web', 'nms', 'snmp', 'telnet', 'diagram', 'trainer'].includes(source)
  )
    return log('invalid');
  if (
    s.allowed &&
    (source === 'trainer' ||
      (!['access', 'inspect', 'ack', 'clear'].includes(type) &&
        !s.allowed.includes(type === 'set' || type === 'connect' ? key : type)))
  )
    return log('denied');
  const remote = isRemote(source);
  if (type === 'access') {
    if (!remote || !controlled.includes(key) || (value !== 'view' && value !== 'control' && value !== 'off'))
      return log('invalid');
    const network = snapshot(s).management;
    if (value !== 'off' && (!network[key] || (key !== 'nms' && !network[source]))) return log('unreachable');
    return log('ok', { access: { ...s.access, [key]: value } }, s.access[key], value);
  }
  if (remote) {
    if (type === 'connect' || type === 'fault') return log('denied');
    const network = snapshot(s).management;
    const session = source === 'nms' ? 'nms' : remoteUnit(s, cmd);
    if (!controlled.includes(session)) return log('invalid');
    if (!network[session]) return log('unreachable');
    if (source === 'nms') {
      if (!['ack', 'clear', 'inspect'].includes(type) && (!network.snmp || !network[remoteUnit(s, cmd)]))
        return log('unreachable');
    } else if (!network[source]) return log('unreachable');
    if (s.access[session] !== 'control' && !(type === 'inspect' && s.access[session] === 'view'))
      return log('session');
  }
  if (type === 'ack' || type === 'clear') {
    const active = snapshot(s).alarms.find((a) => a.id === key);
    const retained = s.history.find((a) => a.id === key);
    if (!active && !retained) return log('invalid');
    // RADview pp.531,542. MP4100 p.451 supports clearing history, not ACK.
    const mpHistory = type === 'clear' && source === 'front' && retained &&
      ['mp', 'card', 'e1'].includes(retained.unit);
    if (!legacyAlarm && source !== 'nms' && !mpHistory) return log('denied');
    if (type === 'clear') {
      if (active) return log('active');
      return log('ok', { history: s.history.filter((a) => a.id !== key) }, true, false);
    }
    if (active) return log('ok', { acknowledged: { ...s.acknowledged, [key]: true } }, active.ack, true);
    return log(
      'ok',
      { history: s.history.map((a) => (a.id === key ? { ...a, ack: true } : a)) },
      retained?.ack,
      true,
    );
  }
  if (type === 'inspect') return log(inspectable.has(key) ? 'ok' : 'invalid');
  if (type === 'fault' || type === 'connect') {
    if (type === 'fault' && source !== 'trainer') return log('denied');
    if (typeof value !== 'boolean' || !(type === 'fault' ? faultIds : connectors).includes(key))
      return log('invalid');
    const field = type === 'fault' ? 'faults' : 'connections';
    return log('ok', { [field]: { ...s[field], [key]: value } }, s[field][key], value);
  }
  if (type === 'set') {
    if (!validValue(key, value)) return log('value');
    if (manualPowerLocked(s, source, key)) return log('denied');
    const field = catalog.get(key);
    if (!field || (field.trainer && source !== 'trainer')) return log('denied');
    const unit = owner(s, field.unit);
    if (!field.trainer && devices.includes(unit) && !snapshot(s).power[unit]) return log('offline');
    return log('ok', { values: { ...s.values, [key]: value } }, s.values[key], value);
  }
  if (type === 'switch') {
    if (!redundant.includes(key)) return log('invalid');
    const before = snapshot(s).backup[key];
    if (
      !supply(s)[key] ||
      s.now < s.bootUntil[key] ||
      !s.connections.select ||
      s.faults[key + (before ? 'Main' : 'Standby')]
    )
      return log('standby');
    return log('ok', { selectedBackup: { ...s.selectedBackup, [key]: !before } }, before, !before);
  }
  if (type === 'reboot' || type === 'save' || type === 'restore') {
    if (!devices.includes(key)) return log('invalid');
    if (!snapshot(s).power[key]) return log('offline');
    if (type === 'reboot') return log('ok', cycle(s, key, true));
    return log('ok', type === 'save' ? { stored: copyUnit(s, key, true) } : { values: copyUnit(s, key) });
  }
  return log('invalid');
}

// Replay only. Recompute the original session, network and active-clear checks;
// the caller must still match every recorded field before accepting this branch.
export function replayLegacyAlarm(s: State, cmd: Command) {
  return cmd.type === 'ack' || cmd.type === 'clear' ? apply(s, cmd, true) : null;
}

export function transition(s: State, command: Command): State {
  if (command.type === 'tick') {
    const ms = command.ms ?? 0;
    const now = s.now + ms;
    if (ms <= 0 || !Number.isSafeInteger(ms) || !Number.isSafeInteger(now)) return s;
    // Cross boot boundaries in time order: a single catch-up tick must produce
    // exactly the same retained alarm sequence as small animation ticks.
    const due = Object.values(s.bootUntil).filter((t) => s.now < t && t <= now);
    if (s.feedbackAt !== null && s.values.aupc) {
      for (let i = 1; i <= maxCorrections; i++) {
        const correction = s.feedbackAt + correctionMs * i;
        if (correction > s.now && correction <= now) due.push(correction);
      }
    }
    let cursor = s;
    for (const t of [...new Set(due)].sort((a, b) => a - b)) {
      const step = { ...cursor, now: t };
      const current = snapshot(step);
      cursor = recordDemod(reconcile(step, snapshot(cursor).alarms, current.alarms), current);
    }
    return { ...cursor, now };
  }
  let next = apply(s, command);
  if (next.connections !== s.connections || next.faults !== s.faults) {
    const before = supply(s),
      after = supply(next);
    if (!after.nms && before.nms) next = { ...next, access: { ...next.access, nms: 'off' } };
    for (const id of devices) if (before[id] !== after[id]) next = cycle(next, id, after[id]);
  }
  if (
    next.values === s.values &&
    next.connections === s.connections &&
    next.faults === s.faults &&
    next.selectedBackup === s.selectedBackup &&
    next.bootUntil === s.bootUntil
  )
    return next;
  const old = snapshot(s);
  if (s.chain === 'scpc' && next.values.aupc) {
    const changingLoop =
      command.type === 'set' &&
      ['rain', 'txPower', 'gain', 'attenuation'].includes(command.key ?? '') &&
      s.values[command.key ?? ''] !== next.values[command.key ?? ''];
    const lostFeedback = !old.lock || !old.tx || !snapshot(next).lock;
    if (!s.values.aupc || changingLoop || lostFeedback) {
      const ready = Math.max(next.now, next.bootUntil.cdm ?? 0, next.bootUntil.buc ?? 0);
      next = { ...next, feedbackAt: ready };
    }
  } else if (next.feedbackAt !== null) next = { ...next, feedbackAt: null };
  const current = snapshot(next);
  // One external command => one event, including automatic consequences.
  // Do not synthesize a manual switch (that would be false learner evidence).
  if (command.type !== 'switch') {
    const changed = ['buc', s.chain === 'tdma' ? 'cel' : 'cdm'].filter(
      (id) => old.backup[id] !== current.backup[id],
    );
    if (changed.length) {
      const standby = changed.filter((id) => current.backup[id]).length;
      const reason = !standby ? 'toMain' : standby === changed.length ? 'toStandby' : 'rerouted';
      const event = next.events[next.events.length - 1];
      next = { ...next, events: [...s.events, { ...event, reason }] };
    }
  }
  return recordDemod(reconcile(next, old.alarms, current.alarms), current);
}
