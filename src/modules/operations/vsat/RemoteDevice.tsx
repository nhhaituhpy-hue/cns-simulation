import { Maintenance } from './RemoteActions';
import type { PanelProps } from './panel';
import { Edit, LinkLevels, Readings, Traffic } from './RemoteReadings';
import { Alarms, Events } from './RemoteEvents';
import { Performance } from './RemotePerformance';

export const pages = {
  modem: ['Modem', 'Modem'],
  amp: ['Amplifier', 'Khuếch đại'],
  odu: ['BUC / LNB', 'BUC / LNB'],
  maintenance: ['Maintenance', 'Bảo dưỡng'],
  alarms: ['Alarms', 'Cảnh báo'],
  events: ['Events', 'Sự kiện'],
  overview: ['Overview', 'Tổng quan'],
  site: ['Site setup', 'Thiết lập trạm'],
  profiles: ['Profiles', 'Cấu hình mạng'],
  timing: ['Timing / TLC', 'Đồng bộ / TLC'],
  ip: ['IP routing / VLAN', 'Định tuyến IP / VLAN'],
  qos: ['QoS', 'QoS'],
  stats: ['Statistics', 'Thống kê'],
  pointing: ['Pointing', 'Căn chỉnh anten'],
};
export type Page = keyof typeof pages;
export const menus: Record<string, Page[]> = {
  cel: [
    'overview',
    'site',
    'profiles',
    'timing',
    'ip',
    'qos',
    'stats',
    'pointing',
    'alarms',
    'events',
    'maintenance',
  ],
  cdm: ['overview', 'modem', 'odu', 'stats', 'alarms', 'events', 'maintenance'],
  buc: ['overview', 'amp', 'stats', 'alarms', 'events', 'maintenance'],
};
const groups: Partial<Record<Page, string[]>> = {
  modem: [
    'interface',
    'cdmClock',
    'txFreq',
    'rxFreq',
    'modulation',
    'fec',
    'dataRate',
    'symbolRate',
    'rollOff',
    'carrier',
    'txPower',
    'aupc',
  ],
  amp: ['gain', 'attenuation', 'mute'],
  odu: ['lnbPower', 'lnbVoltage'],
  site: ['site', 'ip'],
  profiles: ['profile', 'outroute', 'rxInput'],
  timing: ['tdmaSync', 'tlc', 'acm', 'modulator'],
  ip: ['routing', 'vlan'],
  qos: ['cir', 'mir', 'load'],
  pointing: ['azimuth', 'elevation', 'polarization'],
};

type DeviceProps = PanelProps & { unit: 'cel' | 'buc' | 'cdm'; page: Page; writable: boolean };
export function Device(props: DeviceProps) {
  const { lang, view: v, state, page, unit } = props;
  const vi = lang === 'vi';
  const keys = groups[page];
  const config = state.values;
  return (
    <>
      {page === 'alarms' && <Alarms {...props} />}
      {page === 'events' && <Events {...props} />}
      {page === 'maintenance' && <Maintenance {...props} source="web" />}
      {unit === 'cdm' && (page === 'overview' || page === 'modem') && (
        <Readings
          rows={[
            [vi ? 'Giao diện' : 'Interface', config.interface],
            ['TX IF', config.txFreq, 'MHz'],
            ['RX IF', config.rxFreq, 'MHz'],
            ['MODCOD', v.modcod],
            ['AUPC', config.aupc],
            [vi ? 'Bù mức' : 'Boost', v.boost, 'dB'],
            [vi ? 'Sóng mang' : 'Carrier', config.carrier],
            ['TX RF', v.tx],
            ['RX RF', v.rx],
          ]}
        />
      )}
      {((unit === 'buc' && page !== 'maintenance') || page === 'odu') && (
        <Readings
          rows={[
            [vi ? 'Nhiệt độ BUC' : 'BUC temperature', v.temperature, '°C'],
            [vi ? 'Dòng BUC' : 'BUC current', v.current, 'A'],
            ['RF', v.tx ? v.txPower : '—', 'dBm'],
            ['MUTE', config.mute],
            [vi ? 'Độ lợi' : 'Gain', config.gain, 'dB'],
            [vi ? 'Suy hao' : 'Attenuation', config.attenuation, 'dB'],
            ['Firmware · TST', config.firmware],
          ]}
        />
      )}
      {page === 'odu' && (
        <button type="button" onClick={() => props.open('buc', 'buc')}>
          {vi ? 'Mở BUC' : 'Open BUC'}
        </button>
      )}
      {unit === 'cel' && page === 'overview' && (
        <Readings
          rows={[
            [vi ? 'Trạm' : 'Site', config.site],
            [vi ? 'Cấu hình' : 'Profile', config.profile],
            ['IP', config.ip],
            ['LAN1', v.lan1],
            ['LAN2', v.lan2],
            ['RX1 / RX2', `${v.rx1 ? 'ON' : 'OFF'} / ${v.rx2 ? 'ON' : 'OFF'}`],
          ]}
        />
      )}
      {unit !== 'buc' && ['overview', 'profiles', 'pointing', 'stats'].includes(page) && <LinkLevels {...props} />}
      {unit === 'cel' && ['overview', 'timing', 'stats'].includes(page) && (
        <Readings
          rows={[
            ['TDM', v.rx],
            [vi ? 'Đồng bộ TDMA' : 'TDMA sync', v.sync],
            ['MODCOD', v.modcod],
            [vi ? 'Khe TDMA' : 'TDMA slot', v.slot],
            [vi ? 'Số khe được cấp' : 'Allocated slots', v.allocated],
            ['Burst', v.burst],
            ['TX OUT', v.tx],
          ]}
        />
      )}
      {unit !== 'buc' && ['overview', 'qos', 'ip', 'stats'].includes(page) && <Traffic {...props} />}
      {page === 'stats' && (
        <Performance
          {...props}
          online
          initialMetric={unit === 'buc' ? 'temperature' : unit === 'cel' ? 'throughput' : 'ebNo'}
        />
      )}
      {page === 'pointing' && (
        <>
          <Readings rows={[[vi ? 'Suy hao lệch hướng' : 'Pointing loss', v.pointingLoss, 'dB']]} />
          <p>
            {vi ? 'Căn anten tại chỗ · Theo dõi C/N và Eb/No.' : 'Local dish adjustment · Monitor C/N and Eb/No.'}
          </p>
        </>
      )}
      {keys && <Edit {...props} keys={keys} source={page === 'pointing' ? 'diagram' : 'web'} />}
    </>
  );
}
