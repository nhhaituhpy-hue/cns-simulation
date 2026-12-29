import { useState } from 'react';
import { lpodMuteState } from './engine';
import type { PanelProps } from './panel';
import s from './lpod.module.css';

function read({ state, view }: PanelProps) {
  return {
    at: state.now,
    fault: view.alarms.some((alarm) => alarm.unit === 'buc'),
    path: view.backup.buc ? 'Standby' : 'Main',
    amp: state.values.amp === false ? 'Off' : 'On',
    mute: ['Disabled', 'Enabled', 'Fault'][lpodMuteState(state)],
    attenuation: `${state.values.attenuation} dB`,
    forward: view.tx || view.txPower !== 0 ? `${view.txPower} dBm` : '—',
    temperature: `${view.temperature} °C`,
    current: `${view.current} A`,
    firmware: state.values.firmware,
  };
}

// Poll on the simulated clock, not a parallel wall-clock timer. Refresh remounts this page.
export function LpodStatus(props: PanelProps & { summary: boolean }) {
  const { state, summary } = props;
  const [sample, setSample] = useState(() => read(props));
  if (!summary && state.now - sample.at >= 10000) setSample(read(props));
  const rows = [
    ['Model Number', 'PS1-25C'],
    ['Firmware bank · TST', sample.firmware],
    ['Redundancy · TST', sample.path],
    ['RF Amp', sample.amp],
    ['RF Mute', sample.mute],
    ['Attenuation', sample.attenuation],
    ['Forward Power', sample.forward],
    ['Heatsink Temperature', sample.temperature],
    ['BUC Current', sample.current],
  ];
  return (
    <div className={s.panel}>
      <table className={s.monitor}>
        <thead>
          <tr>
            <th>PARAMETER</th>
            <th>MONITOR</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Summary Fault</th>
            <td data-fault={sample.fault}>{sample.fault ? 'FAULT' : 'OK'}</td>
          </tr>
          {rows.map(([label, value]) => (
            <tr key={String(label)}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
          {!summary && (
            <tr>
              <th scope="row">TST · Auto Refresh 10 s</th>
              <td>{Math.floor(sample.at / 1000)} s</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

type Sample = { second: number; temperature: number; power: number | null; amp: number; mute: number };
function observe({ view, state }: PanelProps): Sample {
  return {
    second: Math.floor(state.now / 1000),
    temperature: view.temperature,
    power: view.txPower === 0 && !view.tx ? null : view.txPower,
    amp: Number(state.values.amp !== false),
    mute: Number(lpodMuteState(state) !== 0),
  };
}

function Plot({ title, samples, unit }: { title: string; samples: (number | null)[]; unit: string }) {
  const latest = samples.at(-1);
  const reading = latest == null ? '—' : `${latest} ${unit}`.trim();
  const numbers = samples.filter((x): x is number => x !== null);
  const high = Math.max(...numbers);
  const low = Math.min(...numbers);
  const points = samples.map((value, i) =>
    value === null
      ? null
      : {
          x: 5 + (490 * i) / Math.max(1, samples.length - 1),
          y: high === low ? 40 : 73 - (66 * (value - low)) / (high - low),
        },
  );
  return (
    <figure className={s.graph}>
      <figcaption>
        {title}: <b>{reading}</b>
      </figcaption>
      <svg role="img" aria-label={`${title}: ${reading}`} viewBox="0 0 500 80">
        <path d="M0 7H500M0 40H500M0 73H500" stroke="#bbc7d3" />
        {points.map((pt, i) => {
          const prev = points[i - 1];
          return (
            pt && (
              <g key={i}>
                {prev && (
                  <line x1={prev.x} y1={prev.y} x2={pt.x} y2={pt.y} stroke="#124599" strokeWidth="2" />
                )}
                <circle cx={pt.x} cy={pt.y} r="2" fill="#124599">
                  <title>
                    {samples[i]} {unit}
                  </title>
                </circle>
              </g>
            )
          );
        })}
      </svg>
    </figure>
  );
}

// Observe only this session; never fill in readings for unobserved seconds.
export function LpodSamples(props: PanelProps & { graphs: boolean }) {
  const [unit, setUnit] = useState('dBm');
  const now = observe(props);
  const [history, update] = useState([now]);
  const last = history[history.length - 1];
  if (now.second !== last.second) {
    const gap = now.second - last.second;
    update(gap === 1 ? [...history.slice(-59), now] : [now]);
  }
  const vi = props.lang === 'vi';
  return (
    <div className={s.panel}>
      <b>
        TST · {vi ? 'Mẫu đo khi mở trang' : 'Samples while this page is open'} · {history[0].second}–
        {last.second} s
      </b>
      {props.graphs ? (
        <>
          <Plot title="Temperature" samples={history.map((row) => row.temperature)} unit="°C" />
          <Plot
            title="Power"
            samples={history.map(({ power }) =>
              power === null || unit === 'dBm' ? power : Number((10 ** ((power - 30) / 10)).toPrecision(4)),
            )}
            unit={unit}
          />
          <label>
            Amplified Output Power{' '}
            <select value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option>dBm</option>
              <option value="W">Watts</option>
            </select>
          </label>
          <Plot title="Amplifier Status" samples={history.map((row) => row.amp)} unit="" />
          <Plot title="Mute Status · Tx" samples={history.map((row) => row.mute)} unit="" />
        </>
      ) : (
        <div className={s.log}>
          <table className={s.monitor}>
            <thead>
              <tr>
                <th>TST</th>
                <th>Temperature</th>
                <th>Power</th>
              </tr>
            </thead>
            <tbody>
              {history
                .slice()
                .reverse()
                .map((row) => (
                  <tr key={row.second}>
                    <td>{row.second} s</td>
                    <td>{row.temperature} °C</td>
                    <td>{row.power === null ? '—' : `${row.power} dBm`}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
