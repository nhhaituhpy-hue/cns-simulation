import { recordDemod } from './engine-alarms';
import { snapshot } from './engine-link';
import type { Flags, Options, Param, State, Value } from './engine-types';

// Page = one-based PDF page, not the page printed in the footer. Defaults are
// always TST presets; fidelity describes the control, not the station plan.
type Limits = Pick<Param, 'options' | 'min' | 'max' | 'step' | 'suffix'>;
const range = (min: number, max: number, step: number, suffix = '') => ({ min, max, step, suffix });
const choice = (...options: Value[]) => ({ options });
function group(unit: string, name: string) {
  return (
    key: string,
    label: string,
    vi: string,
    preset: Value,
    page: number,
    limits: Limits = {},
    fidelity: Param['fidelity'] = 'manual-backed',
    trainer = false,
  ): Param => ({
    unit,
    key,
    label,
    vi,
    group: name,
    default: preset,
    page,
    ...limits,
    fidelity,
    trainer,
  });
}
const mp = group('mp', 'TS Assignment');
const cdm = group('cdm', 'SCPC');
const buc = group('buc', 'Amplifier');
const lnb = group('lnb', 'LNB');
const dish = group('antenna', 'Pointing');
const weather = group('weather', 'RF');
const cel = group('cel', 'Profile');
const ip = group('cel', 'LAN / QoS');
const model = 'training-model';
export const params: Param[] = [
  mp('timeslot', 'Start TS', 'Khe thời gian đầu', 1, 336, range(1, 31, 1)),
  mp('crossConnect', 'Cross-connect', 'Đấu chéo', true, 167, {}, model),
  mp('clock', 'Clock source', 'Nguồn đồng hồ', 'Internal', 78, choice('Internal', 'Line', 'External'), model),
  cdm('txFreq', 'Tx frequency', 'Tần số phát', 1200, 251, range(950, 2250, 0.0001, 'MHz')),
  cdm('rxFreq', 'Rx frequency', 'Tần số thu', 1400, 257, range(950, 2250, 0.0001, 'MHz')),
  cdm('symbolRate', 'Symbol rate', 'Tốc độ ký hiệu', 2048, 251, range(4.8, 3000, 0.001, 'ksps')),
  cdm('dataRate', 'Data rate', 'Tốc độ dữ liệu', 2048, 251, range(2.4, 10240, 0.001, 'kbps')),
  cdm(
    'modulation',
    'Modulation',
    'Điều chế',
    'QPSK',
    47,
    choice('BPSK', 'QPSK', 'OQPSK', '8-PSK', '8-QAM', '16-QAM'),
  ),
  cdm('fec', 'FEC rate', 'Tỷ lệ mã FEC', '1/2', 47, choice('1/2', '2/3', '3/4', '7/8')),
  cdm('rollOff', 'Roll-off (%)', 'Hệ số dốc lọc (%)', 35, 47, choice(5, 10, 15, 20, 25, 35)),
  cdm('carrier', 'Tx carrier', 'Sóng mang phát', true, 48),
  cdm('txPower', 'Tx level', 'Mức phát IF', -20, 48, range(-40, 0, 0.1, 'dBm')),
  cdm('aupc', 'AUPC', 'Tự điều khiển công suất đường lên', false, 43),
  cdm('cdmClock', 'Tx clock', 'Đồng hồ phát', 'Internal', 48, choice('Internal', 'External', 'Loop')),
  cdm('interface', 'Data interface', 'Giao diện dữ liệu', 'E1', 37, choice('E1', 'Serial', 'IP'), model),
  buc('gain', 'Effective gain', 'Độ lợi hiệu dụng', 60, 26, range(50, 75, 0.25, 'dB'), model),
  // MN-LPOD Rev 10, Fig. 4-6. TST starts on air, not at factory AMP/ATT/MUT.
  buc('remoteAddress', 'Remote Address', 'Địa chỉ từ xa', 1, 82, range(1, 9999, 1), 'stored-only'),
  buc(
    'baudRate',
    'Baud Rate',
    'Tốc độ baud',
    9600,
    82,
    choice(2400, 4800, 9600, 19200, 38400),
    'stored-only',
  ),
  buc('amp', 'Amplifier', 'Bộ khuếch đại', true, 83),
  buc('attenuation', 'Attenuation', 'Suy hao', 0, 83, range(0, 20, 0.25, 'dB')),
  buc('attOffset', 'Attenuation Offset', 'Bù suy hao', 0, 111, range(0, 20, 0.25, 'dB'), 'stored-only'),
  buc('autoRecovery', 'Fault Recovery', 'Tự phục hồi sau lỗi', true, 111, {}, 'stored-only'),
  buc('mute', 'Mute', 'Khóa phát', false, 83),
  buc('auxMute', 'AUX Mute', 'Khóa phát phụ', false, 112, {}, 'stored-only'),
  buc(
    'offlineMute',
    'Offline Mute',
    'Chế độ khóa khi dự phòng',
    'Disabled',
    83,
    choice('Disabled', 'Enabled', 'MuteRx', 'MuteTx', 'MuteRx+LNB', 'MuteTx+LNB'),
    'stored-only',
  ),
  buc('refAdjust', 'Ref Freq Adjust', 'Chỉnh tần số chuẩn', 87, 128, range(0, 255, 1), 'stored-only'),
  buc('extRefMute', 'Ext Ref Mute', 'Khóa phát khi mất chuẩn ngoài', false, 136, {}, 'stored-only'),
  // LPT specifies the xx.xx wire format, not a calibrated detector range.
  buc(
    'lowForward',
    'Low Forward Power Threshold',
    'Ngưỡng công suất thuận thấp',
    0,
    121,
    range(0, 99.99, 0.01, 'dBm'),
    'stored-only',
  ),
  buc('fskAddress', 'FSK Address', 'Địa chỉ FSK', 1, 132, range(1, 15, 1), 'stored-only'),
  buc(
    'temperature',
    'Heatsink temperature',
    'Nhiệt độ tản nhiệt',
    40,
    103,
    range(-40, 120, 1, '°C'),
    model,
    true,
  ),
  buc(
    'firmware',
    'Firmware bank',
    'Bộ nhớ vi chương trình',
    'TST-A',
    103,
    choice('TST-A', 'TST-B'),
    'stored-only',
  ),
  buc('maintenance', 'Maintenance', 'Bảo dưỡng', false, 44, {}, model, true),
  lnb('lnbPower', 'LNB power', 'Cấp nguồn LNB', true, 290),
  lnb('lnbVoltage', 'LNB voltage (V)', 'Điện áp LNB (V)', 13, 409, choice(13, 18)),
  lnb('drift', 'LO drift', 'Độ trôi dao động nội', 0, 257, range(-500, 500, 1, 'kHz'), model, true),
  dish('azimuth', 'Azimuth', 'Góc phương vị', 180, 129, range(0, 360, 0.1, '°'), model),
  dish('elevation', 'Elevation', 'Góc ngẩng', 45, 129, range(0, 90, 0.1, '°'), model),
  dish('polarization', 'Polarization', 'Phân cực', 'H', 129, choice('H', 'V'), model),
  weather('rain', 'Rain loss', 'Suy hao do mưa', 0, 136, range(0, 40, 0.1, 'dB'), model, true),
  weather(
    'interference',
    'Adjacent interference',
    'Nhiễu kênh lân cận',
    0,
    136,
    range(0, 40, 0.1, 'dB'),
    model,
    true,
  ),
  cel('profile', 'Profile', 'Cấu hình mạng', 'Star', 14, choice('Star', 'Mesh')),
  cel('site', 'Site', 'Trạm', 'TST', 12, choice('TST', 'TST-B'), model),
  cel('meshHub', 'Mesh network', 'Mạng lưới Mesh', false, 14, {}, model, true),
  cel('outroute', 'Outroute', 'Tần số tuyến xuống', 1500, 15, range(950, 2150, 0.001, 'MHz'), model),
  cel('rxInput', 'IF input', 'Đầu vào IF', 'RX1', 9, choice('RX1', 'RX2')),
  cel('tdmaSync', 'TDMA timing', 'Đồng bộ TDMA', true, 16, {}, model),
  cel('tlc', 'TLC', 'Điều khiển mức phát', true, 16),
  cel('acm', 'ACM', 'Điều chế và mã hóa thích nghi', true, 140, {}, model),
  cel('modulator', 'Modulator', 'Bộ điều chế', true, 15),
  ip('routing', 'Routing', 'Định tuyến', true, 17, {}, model),
  ip('vlan', 'VLAN', 'VLAN dịch vụ', 100, 12, range(1, 4094, 1), model),
  ip('ip', 'IP address', 'Địa chỉ IP', '192.0.2.10', 12, {}, model),
  ip('cir', 'CIR', 'Tốc độ cam kết', 512, 43, range(0, 16384, 1, 'kbps'), model),
  ip('mir', 'MIR', 'Tốc độ tối đa', 2048, 43, range(0, 16384, 1, 'kbps'), model),
  ip('load', 'Offered traffic', 'Lưu lượng yêu cầu', 1024, 43, range(0, 32768, 1, 'kbps'), model),
];
export const connectors = [
  'ac',
  'dc',
  'ups',
  'mpPower',
  'cdmPower',
  'celPower',
  'e1',
  'serial',
  'ifTx',
  'ifRx',
  'lan1',
  'lan2',
  'usb',
  'alarm',
  'select',
  'buc',
  'lnb',
  'antenna',
  'management',
  'rx2',
];
export const faultIds = [
  'snmp',
  'web',
  'mpCard',
  'e1Sync',
  'bucHot',
  'bucCurrent',
  'lnbDrift',
  'ifSwap',
  'ifShort',
  'ifLoss',
  'hub',
  'tdm',
  'tdma',
  'cdmMain',
  'cdmStandby',
  'bucMain',
  'bucStandby',
  'celMain',
  'celStandby',
  'failover',
  'ac',
  'dc',
  'ups',
  'remote',
  'rx1',
  'rx2',
  'telnet',
];
export const devices = ['mp', 'cdm', 'cel', 'buc'];
export const controlled = [...devices, 'lnb', 'nms'];
export const catalog = new Map(params.map((p) => [p.key, p]));
export function validValue(key: string, value: unknown): value is Value {
  const p = catalog.get(key);
  if (!p || typeof value !== typeof p.default) return false;
  if (p.options) return p.options.some((option) => value === option);
  if (typeof value === 'number' && p.min !== undefined && p.max !== undefined && p.step) {
    const ticks = (value - p.min) / p.step;
    return value >= p.min && value <= p.max && Math.abs(ticks - Math.round(ticks)) < 1e-7;
  }
  if (typeof value === 'string')
    return key === 'ip' && /^192\.0\.2\.[1-9]\d{0,2}$/.test(value) && Number(value.split('.')[3]) < 255;
  return typeof value === 'boolean';
}
function flags(keys: string[], preset: boolean, overrides?: Flags): Flags {
  return Object.fromEntries(
    keys.map((key) => [key, typeof overrides?.[key] === 'boolean' ? overrides[key] : preset]),
  );
}
export function initial(options: Options = {}): State {
  const values = Object.fromEntries(
    params.map((p) => {
      const value = options.values?.[p.key];
      return [p.key, validValue(p.key, value) ? value : p.default];
    }),
  );
  const state: State = {
    now: 0,
    runId: options.runId ?? 'TST',
    scenarioId: options.scenarioId ?? 'free',
    chain: options.chain ?? 'scpc',
    values,
    stored: { ...values },
    connections: flags(connectors, true, options.connections),
    faults: flags(faultIds, false, options.faults),
    events: [],
    history: [],
    cdmLog: [],
    feedbackAt: null,
    access: Object.fromEntries(controlled.map((unit) => [unit, 'off'])),
    ...(options.allowed ? { allowed: [...options.allowed] } : {}),
    bootUntil: {},
    selectedBackup: flags(['cdm', 'cel', 'buc'], false),
    acknowledged: {},
  };
  return recordDemod(state, snapshot(state));
}
