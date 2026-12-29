import { useState } from 'react';
import type { PanelProps } from './panel';
import styles from './remote.module.css';

const metrics = {
  ebNo: ['Eb/No', 'Eb/No', 'dB'],
  esNo: ['Es/No', 'Es/No', 'dB'],
  cn: ['C/N', 'C/N', 'dB'],
  margin: ['Margin', 'Dự trữ', 'dB'],
  rxLevel: ['Rx level', 'Mức thu', 'dBm'],
  throughput: ['Throughput', 'Thông lượng', 'kbps'],
  latency: ['Latency', 'Độ trễ', 'ms'],
  loss: ['Packet loss', 'Mất gói', '%'],
  queue: ['Queue', 'Hàng đợi', ''],
  temperature: ['BUC temperature', 'Nhiệt độ BUC', '°C'],
  current: ['BUC current', 'Dòng BUC', 'A'],
};
type Metric = keyof typeof metrics;
type Props = Pick<PanelProps, 'view' | 'state' | 'lang'> & { online: boolean; initialMetric?: Metric };
const keys = Object.keys(metrics) as Metric[];

// Keep only the samples actually observed in this instrument, never interpolate past polling gaps.
function Plot({ state, view, lang, initialMetric = 'ebNo' }: Props) {
  const vi = lang === 'vi';
  const [metric, setMetric] = useState<Metric>(initialMetric);
  const second = Math.floor(state.now / 1000);
  const [history, setHistory] = useState([{ second, view }]);
  const last = history[history.length - 1];
  if (last.second !== second || keys.some((k) => last.view[k] !== view[k])) {
    const keep = second < last.second ? [] : history.filter((s) => s.second < second).slice(-59);
    setHistory([...keep, { second, view }]);
  }
  const [en, vn, unit] = metrics[metric];
  const label = vi ? vn : en;
  const values = history.map((s) => s.view[metric]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const start = history[0].second;
  const points = history.map((s) => ({
    x: 10 + ((s.second - start) * 480) / Math.max(1, second - start),
    y: low === high ? 70 : 128 - ((s.view[metric] - low) * 116) / (high - low),
    value: s.view[metric],
    second: s.second,
  }));
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.line}>
        <label>
          {vi ? 'Số đo' : 'Measurement'}{' '}
          <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {metrics[k][vi ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <strong>
          {view[metric]} {unit}
        </strong>
      </figcaption>
      <div className={styles.scale}>
        <span>
          {high} {unit}
        </span>
        <span>
          {low} {unit}
        </span>
      </div>
      <svg role="img" viewBox="0 0 500 140" aria-label={`${label}: ${view[metric]} ${unit}`}>
        <path d="M10 12H490 M10 41H490 M10 70H490 M10 99H490 M10 128H490" stroke="#c9d4dc" />
        {points.map((p, i) => (
          <g key={p.second}>
            {i > 0 && p.second === points[i - 1].second + 1 && (
              <line x1={points[i - 1].x} x2={p.x} y1={points[i - 1].y} y2={p.y} stroke="#007f92" strokeWidth={2} />
            )}
            <circle cx={p.x} cy={p.y} r={3} fill="#004c65">
              <title>
                {p.second} s: {p.value} {unit}
              </title>
            </circle>
          </g>
        ))}
      </svg>
      <div className={styles.axis}>
        <span>{start} s</span>
        <span>TST · {second} s</span>
      </div>
      <details>
        <summary>
          {vi ? 'Mẫu đo' : 'Samples'} ({points.length})
        </summary>
        <ol>
          {points.map((p) => (
            <li key={p.second}>
              {p.second} s · {p.value} {unit}
            </li>
          ))}
        </ol>
      </details>
    </figure>
  );
}

export function Performance(props: Props) {
  const { state, online, lang } = props;
  return online ? (
    <Plot key={JSON.stringify([state.runId, state.scenarioId, state.chain])} {...props} />
  ) : (
    <p role="status">{lang === 'vi' ? 'Gián đoạn thu thập số liệu' : 'Polling interrupted'}</p>
  );
}
