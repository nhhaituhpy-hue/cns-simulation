import { useId, type ReactNode } from 'react';
import type { Param } from './engine';
import type { RadioProps } from './RackControls';
import { mhz, type Entry } from './rackMenu';
import css from './RadioScreen.module.css';

// Each column is a seven-dot strip, least significant bit at the top.
const glyphs: Record<string, number[]> = {
  '0': [62,65,65,65,62], '1': [0,66,127,64,0], '2': [98,81,73,73,70], '3': [34,65,73,73,54],
  '4': [24,20,18,127,16], '5': [39,69,69,69,57], '6': [62,73,73,73,50], '7': [1,113,9,5,3],
  '8': [54,73,73,73,54], '9': [38,73,73,73,62], '.': [0,96,96,0,0],
  'µ': [124,32,32,60,32], '°': [6,9,9,6,0], '%': [35,19,8,100,98], '#': [20,127,20,127,20],
  '(': [0,28,34,65,0], ')': [0,65,34,28,0], '+': [8,8,62,8,8], '·': [0,8,8,0,0],
  ' ': [0,0,0,0,0], '/': [32,16,8,4,2], ':': [0,54,54,0,0], '-': [8,8,8,8,8],
  B: [127,73,73,73,54], E: [127,73,73,73,65], F: [127,9,9,9,1], G: [62,65,73,73,122],
  H: [127,8,8,8,127], I: [0,65,127,65,0], J: [32,64,65,63,1], K: [127,8,20,34,65],
  L: [127,64,64,64,64], N: [127,4,8,16,127], O: [62,65,65,65,62], P: [127,9,9,9,6],
  R: [127,9,25,41,70], T: [1,1,127,1,1], U: [63,64,64,64,63], V: [31,32,64,32,31],
  W: [63,64,56,64,63], X: [99,20,8,20,99], Y: [3,4,120,4,3], Z: [97,81,73,69,67],
  a: [32,84,84,84,120], b: [127,72,68,68,56], c: [56,68,68,68,68], d: [56,68,68,72,127],
  f: [8,126,9,1,2], g: [8,84,84,84,60], h: [127,8,4,4,120], i: [0,68,125,64,0],
  j: [32,64,68,61,0], k: [127,16,40,68,0], l: [0,65,127,64,0], m: [124,4,56,4,120],
  o: [56,68,68,68,56], p: [124,20,20,20,8], q: [8,20,20,20,124], r: [124,8,4,4,8],
  s: [72,84,84,84,36], t: [4,63,68,64,32], v: [28,32,64,32,28], w: [60,64,48,64,60],
  x: [68,40,16,40,68], y: [12,80,80,80,60], z: [68,100,84,76,68],
  A: [126,9,9,9,126], C: [62,65,65,65,34], D: [127,65,65,34,28], M: [127,2,12,2,127],
  S: [38,73,73,73,50], Q: [62,65,81,33,94], e: [56,84,84,84,24], n: [124,4,4,4,120], u: [60,64,64,64,124],
};

export function Pixel({ text }: { text: string }) {
  const width = text.length * 6 - 1;
  let path = '';
  for (let i = 0; i < text.length; i++) {
    const columns = glyphs[text[i]];
    if (!columns) return <span>{text}</span>;
    for (const [x, column] of columns.entries()) {
      for (let y = 0; y < 7; y++) {
        if (column & (1 << y)) path += `M${6 * i + x} ${y}h1v1h-1Z`;
      }
    }
  }
  return <span className={css.pixel} style={{ width: `${width / 7}em`, maxWidth: '100%' }}>
    <span className={css.transcript}>{text}</span>
    <svg aria-hidden="true" viewBox={`0 0 ${width} 7`} fill="currentColor"><path d={path} /></svg>
  </span>;
}

function Navigation({ labels }: { labels: string[] }) {
  return <div className={css.navigation}>{labels.map((label, i) => <span key={i}>{label}</span>)}</div>;
}

export function RadioMenu({ title, rows, index, labels }: { title: string; rows: Entry[]; index: number; labels: string[] }) {
  const start = Math.max(0, index - 3);
  return <div className={css.menu}>
    <div className={css.heading}><Pixel text={title} /></div>
    {rows.slice(start, start + 4).map((row, i) => <div className={css.row} key={start + i}
      aria-current={index === start + i} data-selected={index === start + i} data-folder={!!row.list}>
      <Pixel text={row.label} />
    </div>)}
    {rows.length === 1 && <div>{title === 'Alerts' ? 'No alerts' : 'No alarms'}</div>}
    <Navigation labels={labels} />
  </div>;
}

function Level({ param, value }: { param: Param; value: number }) {
  const id = useId();
  const intensity = param.key.endsWith('Brightness');
  const outline = intensity ? 'M1 2H101V13H1Z' : 'M1 12h10v-1h10v-1h10V9h10V8h10V7h10V6h10V5h10V4h10V3h10v10H1Z';
  return <div className={css.level} role="meter" aria-label={param.label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
    <svg viewBox="0 0 124 16" aria-hidden="true" fill="currentColor" shapeRendering="crispEdges">
      <defs>
        <clipPath id={id}><rect x="1" width={value} height="14" /></clipPath>
        {intensity && <pattern id={`${id}-dots`} width="2" height="2" patternUnits="userSpaceOnUse">
          <path d="M0 0h1v1H0zM1 1h1v1H1z" />
        </pattern>}
      </defs>
      <path d={outline} stroke="currentColor" fill="none" />
      <path d={outline} clipPath={`url(#${id})`} fill={intensity ? `url(#${id}-dots)` : 'currentColor'} />
      <g transform="translate(108 0)" stroke="currentColor" fill="none" strokeWidth="1.4">
        {intensity ? <path d="M6 11V9a4 4 0 1 1 4 0v2ZM6 14h4M8 0v2M1 6h2M13 6h2M2 1l2 2M14 1l-2 2" />
          : param.key === 'speakerVolume' ? <path d="M1 6h3l4-4v12l-4-4H1ZM10 5q3 3 0 6M12 3q5 5 0 10" />
          : <path d="M2 11V8a6 6 0 0 1 12 0v3M2 9h3v5H2ZM11 9h3v5h-3Z" />}
      </g>
    </svg>
  </div>;
}

type Tuning = { text: string; digit: number };
function Frequency({ text, digit }: Tuning) {
  const start = [1, 2, 4, 5, 5][digit];
  const end = start + (digit === 4 ? 2 : 1);
  return <span className={css.digits}>
    <Pixel text={text.slice(0, start)} />
    <u><Pixel text={text.slice(start, end)} /></u>
    {end < text.length && <Pixel text={text.slice(end)} />}
  </span>;
}

type ScreenProps = {
  radio: RadioProps; mode: string; quick: string; labels: string[];
  meter?: Param; tuning?: Tuning; children: ReactNode;
};
export function RadioScreen({ radio, mode, children, labels, quick, meter, tuning }: ScreenProps) {
  const { unit, view, state: { values: v } } = radio;
  const tx = unit === 'tx';
  const source = tx ? (view.psuBite ? view.txSource : null) : view.rxSource;
  const status = tx && (v.txService ? 'Service' : view.txStandby ? 'STBY' : view.timeout ? 'Timeout' : '');
  let content = children;
  if (mode === 'ip') {
    const lines = ['Network Ipv4 :', `IP1: ${tx ? v.ip1 : v.rxIp1}`, `NM1: ${v[unit+'Mask1']}`, `IP2: ${tx ? v.ip2 : v.rxIp2}`, `NM2: ${v[unit+'Mask2']}`, `DGW: ${v[unit+'Gateway']}`];
    content = <div className={css.network}>{lines.map(line => <Pixel key={line} text={line} />)}</div>;
  } else if (mode === 'home' || mode === 'quick') {
    content = <>
      {source && <div className={css.source} data-power={source}><Pixel text={source} /></div>}
      {status && <div className={css.status}><Pixel text={status} /></div>}
      <div className={css.frequency}>{tuning ? <Frequency {...tuning} /> : <Pixel text={mhz(v[unit+'Frequency'])} />}</div>
      <div className={css.modulation}><Pixel text={String(v[unit+'Modulation'])} /></div>
      {tuning ? <Navigation labels={labels} /> : meter ? <Level param={meter} value={Number(v[meter.key])} /> :
        <div className={css.footer}>
          {quick === 'recall' && !labels.length ? <Pixel text="CH: No channels" /> : labels.map((label, i) =>
            <span key={i} data-inverse={i === 2 && (!!quick || (!tx && !v.squelch))}>{label && <Pixel text={label} />}</span>)}
        </div>}
    </>;
  } else if (mode !== 'menu') {
    content = <div className={css.setting}>{children}<Navigation labels={labels} /></div>;
  }
  return <div className={css.screen} style={{ opacity: 0.6 + Number(v[unit+'Brightness']) / 250 }}>{content}</div>;
}
