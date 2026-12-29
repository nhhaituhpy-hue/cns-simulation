import type { PanelProps } from './panel';
import type { Value } from './engine';
import { Fields } from './Fields';
import s from './remote.module.css';

export type Reading = [label: string, value: Value, suffix?: string];
export function Readings({ rows }: { rows: Reading[] }) {
  return (
    <dl className={s.readings}>
      {rows.map(([name, value, suffix]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd data-live={typeof value === 'boolean' ? value : undefined}>
            {typeof value === 'boolean' ? (value ? 'ON' : 'OFF') : value}
            {suffix && ` ${suffix}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function LinkLevels({ view: v, lang }: PanelProps) {
  const vi = lang === 'vi';
  return (
    <Readings
      rows={[
        ['C/N', v.cn, 'dB'],
        ['Eb/No', v.ebNo, 'dB'],
        ['Es/No', v.esNo, 'dB'],
        [vi ? 'Mức thu' : 'Rx level', v.rxLevel, 'dBm'],
        [vi ? 'Dự trữ' : 'Margin', v.margin, 'dB'],
        ['LOCK', v.lock],
      ]}
    />
  );
}

export function Traffic({ view: v, lang }: PanelProps) {
  const vi = lang === 'vi';
  return (
    <Readings
      rows={[
        [vi ? 'Thông lượng' : 'Throughput', v.throughput, 'kbps'],
        [vi ? 'Dung lượng' : 'Capacity', v.capacity, 'kbps'],
        [vi ? 'Độ trễ' : 'Latency', v.latency, 'ms'],
        [vi ? 'Mất gói' : 'Packet loss', v.loss, '%'],
        [vi ? 'Hàng đợi' : 'Queue', v.queue],
        [vi ? 'Dịch vụ' : 'Service', v.service],
      ]}
    />
  );
}

type EditProps = PanelProps & { keys: string[]; writable: boolean; source: 'web' | 'nms' | 'diagram' };
export function Edit(props: EditProps) {
  return (
    <div className={s.edit}>
      <Fields {...props} readOnly={!props.writable} />
    </div>
  );
}
