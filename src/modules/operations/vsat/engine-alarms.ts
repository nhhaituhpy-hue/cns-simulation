import type { Alarm, Snapshot, State } from './engine-types';

// IDs address alarm conditions, never presentation strings. Severity mapping is
// TST; page numbers anchor the sensor or function in the manual (see audit).
export function activeAlarms(s: State, view: Snapshot, lowOutput: boolean): Alarm[] {
  const alarms: Alarm[] = [];
  const add = (
    id: string,
    unit: string,
    severity: Alarm['severity'],
    page: number,
    title: string,
    vi: string,
  ) => {
    alarms.push({ id, unit, severity, page, title, vi, ack: !!s.acknowledged[id] });
  };
  const { values: v, connections: c, faults: f } = s;
  const { power, temperature, txPower, margin } = view;
  const scpc = s.chain === 'scpc';
  const radio = scpc ? 'cdm' : 'cel';
  const radioPage = scpc ? 120 : 15;
  for (const id of ['ac', 'dc', 'ups']) {
    const name = id.toUpperCase();
    if (!power[id]) add(`power-${id}`, 'power', 'major', 128, `${name} unavailable`, `Mất nguồn ${name}`);
  }
  for (const id of [radio, 'buc']) {
    const name = id.toUpperCase();
    const page = id === 'buc' ? 87 : scpc ? 572 : 20;
    if (f[id + 'Main']) add(`${id}-main`, id, 'major', page, `${name} main failed`, `Lỗi ${name} chính`);
    if (f[id + 'Standby'])
      add(`${id}-spare`, id, 'major', page, `${name} standby failed`, `Lỗi ${name} dự phòng`);
    if (!power[id] && !f[id + 'Main'] && !f[id + 'Standby']) {
      add(`${id}-offline`, id, 'critical', page, `${name} offline`, `${name} chưa hoạt động`);
    }
  }
  if (f.failover || !c.select)
    add('failover', 'switch', 'major', 573, 'Protection unavailable', 'Mất chuyển dự phòng tự động');
  if (!c.management) add('management', 'nms', 'major', 526, 'Management link down', 'Mất đường quản lý');
  for (const key of ['snmp', 'web', 'telnet']) {
    const name = key.toUpperCase();
    if (f[key]) add(key, 'nms', 'major', 530, `${name} unavailable`, `Mất quản lý ${name}`);
  }
  if (scpc) {
    if (!power.mp) add('mp-offline', 'mp', 'critical', 161, 'MP4100 offline', 'MP4100 chưa hoạt động');
    else if (f.mpCard) add('card', 'card', 'major', 132, 'Module failed', 'Lỗi card ghép kênh');
    else if (v.interface === 'E1' && !view.e1Sync)
      add('e1-loss', 'e1', 'major', 468, 'E1 loss of sync', 'Mất đồng bộ E1');
    else if (view.stopTx === 'e1')
      add('data', 'e1', 'major', 37, 'Data port disconnected', 'Ngắt cổng dữ liệu');
    if (power.mp && (!v.crossConnect || v.timeslot !== 1))
      add('cross-connect', 'mp', 'major', 336, 'TS mapping mismatch', 'Sai đấu chéo khe thời gian');
    if (power.mp && v.clock === 'External')
      add('clock', 'mp', 'major', 78, 'No external clock', 'Không có đồng hồ ngoài');
    if (!c.alarm) add('relay', 'cdm', 'minor', 65, 'Alarm relay disconnected', 'Ngắt rơ-le cảnh báo');
    if (power.cdm && !v.carrier)
      add('carrier-off', 'cdm', 'warning', 48, 'Carrier disabled', 'Đã tắt sóng mang');
  } else {
    if (!c.lan1) add('lan1', 'lan', 'major', 9, 'LAN1 disconnected', 'Mất kết nối LAN1');
    if (!c.lan2) add('lan2', 'cel', 'minor', 9, 'LAN2 management down', 'Mất quản lý LAN2');
    if (!c.usb) add('console', 'cel', 'warning', 9, 'USB console disconnected', 'Ngắt cổng điều khiển USB');
    if (power.cel && ((v.rxInput === 'RX2' && !view.rx2) || (v.rxInput === 'RX1' && !view.rx1))) {
      add('input', 'ifRx', 'major', 9, `${v.rxInput} unavailable`, `Mất tín hiệu ${v.rxInput}`);
    }
    if (power.cel && !view.sync) add('sync', 'cel', 'major', 16, 'TDMA unsynchronized', 'Mất đồng bộ TDMA');
    if (power.cel && !v.modulator)
      add('modulator', 'cel', 'warning', 15, 'Modulator disabled', 'Đã tắt bộ điều chế');
    if (!v.routing || v.vlan !== 100 || v.ip !== '192.0.2.10')
      add('routing', 'cel', 'major', 17, 'IP / VLAN mapping mismatch', 'Sai định tuyến IP / VLAN');
    if (Number(v.mir) === 0 || Number(v.mir) < Number(v.cir))
      add('qos', 'cel', 'major', 43, 'Invalid CIR / MIR', 'CIR / MIR không hợp lệ');
    if (view.queue > 0 && view.service)
      add('queue', 'cel', 'minor', 43, 'Grant below load', 'Lưu lượng vượt cấp phát');
    if (v.meshHub && f.remote) add('remote', 'remote', 'critical', 14, 'Remote offline', 'Mất trạm đối diện');
  }
  if (f.hub) add('hub', 'hub', 'critical', 15, 'Hub offline', 'Mất trạm trung tâm');
  if (f.ifSwap) add('if-swap', 'ifTx', 'major', 44, 'IF cables reversed', 'Đảo cáp IF');
  if (f.ifShort) add('if-short', 'ifRx', 'critical', 9, 'IF short circuit', 'Ngắn mạch IF');
  if (f.ifLoss) add('if-loss', 'ifRx', 'major', 9, 'Excessive IFL loss', 'Suy hao IFL quá mức');
  if (!c.ifTx) add('if-tx', 'ifTx', 'major', 44, 'Tx IF disconnected', 'Ngắt IF phát');
  if (scpc && !c.ifRx) add('if-rx', 'ifRx', 'major', 65, 'Rx IF disconnected', 'Ngắt IF thu');
  if (temperature > 90) add('thermal', 'buc', 'critical', 103, 'Thermal protection', 'Bảo vệ quá nhiệt');
  if (f.bucCurrent) add('current', 'buc', 'critical', 103, 'Overcurrent', 'Quá dòng');
  if (v.mute) add('mute', 'buc', 'warning', 83, 'RF muted', 'Đã khóa phát RF');
  if (txPower > 43) add('overdrive', 'buc', 'major', 26, 'Above P1dB', 'Vượt điểm nén 1 dB');
  if (lowOutput) add('low-tx', 'buc', 'major', 103, 'Low output power', 'Công suất phát thấp');
  if (v.maintenance && power[radio] && (scpc ? v.carrier : v.modulator)) {
    add('rf-safety', 'buc', 'critical', 44, 'Maintenance: disable transmission', 'Bảo dưỡng: phải tắt phát');
  }
  if (!c.lnb || !v.lnbPower) add('lnb-power', 'lnb', 'major', 290, 'No LNB power', 'Mất nguồn LNB');
  if (view.stopRx === 'lnb' && power.lnb) add('drift', 'lnb', 'major', 257, 'LO offset', 'Lệch dao động nội');
  if (!c.antenna || view.pointingLoss > 6)
    add('pointing', 'antenna', 'critical', 129, 'Antenna path lost', 'Mất đường anten');
  if (power[radio] && !view.lock)
    add('unlock', radio, 'critical', scpc ? 129 : 15, 'No receive lock', 'Mất khóa thu');
  if (power[radio] && !view.tx && view.stopTx === radio && (scpc ? v.carrier : v.modulator && view.sync)) {
    add('tx-path', radio, 'major', radioPage, 'Tx path mismatch', 'Sai cấu hình phát');
  }
  if (view.tx && view.rx && margin < 2)
    add('margin', 'carrier', 'warning', 136, 'Low link margin', 'Dự trữ tuyến thấp');
  if (view.stopRx === 'carrier' || view.stopTx === 'carrier')
    add('fade', 'carrier', 'major', 136, 'Carrier degraded', 'Sóng mang suy giảm');
  return alarms;
}

// TST knows the injected cause and target configuration. Those are not
// equipment indications. Keep them in the underlying snapshot for protection,
// legacy event IDs and grading, not in an operator alarm list or topology.
const inferred = new Set([
  'lnb-power', 'drift', 'if-swap', 'if-loss', 'if-tx', 'if-rx', 'cross-connect', 'routing', 'tx-path',
]);
export function indicated(a: Alarm) {
  return !inferred.has(a.id);
}

// MN-CDM570A Rev.1 pp.143–145. Only project the documented Demod Lock
// event from the TST model. Neither losing modem power nor an NMS ACK
// proves a lock recovery. Times are relative to the run, not a fabricated RTC.
export function recordDemod(s: State, view: Snapshot): State {
  if (s.chain !== 'scpc' || !view.power.cdm) return s;
  const kind = view.lock ? 'Clear' : 'Fault';
  if ((s.cdmLog.at(-1)?.kind ?? 'Clear') === kind) return s;
  return { ...s, cdmLog: [...s.cdmLog.slice(-254), { at: s.now, kind, title: 'Demod Lock' }] };
}

// One retained indication per condition. Reassertion is a new occurrence;
// the immutable command stream remains replayable even after a local clear.
export function reconcile(s: State, old: Alarm[], active: Alarm[]): State {
  const current = new Set(active.map((a) => a.id));
  const resolved = old.filter((a) => !current.has(a.id));
  if (!resolved.length && !s.history.some((a) => current.has(a.id))) return s;
  const acknowledged = { ...s.acknowledged };
  for (const a of resolved) delete acknowledged[a.id];
  return { ...s, acknowledged, history: [...resolved, ...s.history.filter((a) => !current.has(a.id))] };
}
