'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PanelProps } from './panel';
import type { Command, Unit } from './engine';
import { Hold, type RadioProps } from './RackControls';
import { RackDisplay } from './RackDisplay';
import { applicable, model } from './rackMenu';
import css from './rack.module.css';

type Light = 'red' | 'green' | 'yellow' | 'off';
type Device = Unit | 'psu';
const title = { tx: 'TRANSMITTER', rx: 'RECEIVER', psu: 'PSU' };
const lamps: Record<string, [string, string]> = {
  LOW: ['Low power', 'Công suất thấp'], AL: ['Alarm', 'Báo động'], SQ: ['Squelch open', 'Mở squelch'],
  REM: ['Remote / SIP / maintenance', 'Điều khiển xa / SIP / bảo trì'], STBY: ['Standby', 'Chờ'],
  OUT: ['RF output', 'Có công suất ra'], SWR: ['High SWR', 'SWR cao'],
  AC: ['AC supply', 'Nguồn xoay chiều'], ON: ['DC output ready', 'Có điện áp ra DC'],
};
const colors = { off: 'tắt', green: 'xanh', red: 'đỏ', yellow: 'vàng' };
function Lamp({ name, light, lang }: { name: string; light: Light; lang: PanelProps['lang'] }) {
  const hint = `${name} · ${lamps[name][lang === 'vi' ? 1 : 0]} · ${lang === 'vi' ? colors[light] : light}`;
  return <span role="img" aria-label={hint} title={hint} data-light={light} className={css.lamp}>{name}</span>;
}

function remoteLamp({ unit, state: { values: v }, view }: RadioProps): Light {
  if (!view[unit]) return 'off';
  if (v[unit + 'Service']) return 'red';
  if (unit === 'tx' && v.audioSource === 'Modgen') return 'off';
  const online = unit === 'tx' ? view.txNet : view.rxNet;
  if (view.sip === 'connected' && online && v[unit + 'Protocol'] === 'ED137') return 'green';
  if (unit === 'rx') return v.lineOut || v.voipOut ? 'yellow' : 'off';
  if (v.audioSource === 'Mic') return 'off';
  return v.audioSource === 'VoIP' || v.audioSource === 'IpTRx' || v.keySource !== 'Mic' || v.sipEnabled ? 'yellow' : 'off';
}

function Rails({ kind, name, children }: { kind: Device; name: string; children: ReactNode }) {
  return <section className={`${css.face} ${css[kind]}`} aria-label={`${title[kind]} ${name}`}>
    <div className={css.cap}>{title[kind]}</div>
    <div aria-hidden="true" className={css.screws}><i /><i /><i /><i /></div>
    {children}
    <div className={css.badge} aria-hidden="true">
      <svg viewBox="0 0 120 48" fill="none" stroke="currentColor">
        <g strokeWidth="1.7" transform="rotate(-18 60 24)">
          <ellipse cx="60" cy="24" rx="39" ry="20" /><ellipse cx="60" cy="24" rx="29" ry="20" />
          <ellipse cx="60" cy="24" rx="15" ry="20" /><path d="M27 14H93M27 34H93M60 4v40" />
        </g>
        <path d="M0 13H120V35H0Z" fill="#131518" stroke="none" />
        <text x="60" y="32" stroke="none" fill="currentColor" textAnchor="middle" fontFamily="Arial,sans-serif" fontWeight="900" fontStyle="italic" fontSize="23">JOTRON</text>
      </svg>
    </div>
  </section>;
}

function Vents({ n }: { n: number }) {
  return <div className={css.grille} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} />)}</div>;
}

function Jack({ radio }: { radio: RadioProps }) {
  const { state, unit, lang, send } = radio;
  const tx = unit === 'tx', key = tx ? 'mic' : 'headset';
  const connected = state.connections[key];
  const action = lang === 'vi' ? (connected ? 'Rút giắc' : 'Cắm giắc') : (connected ? 'Disconnect' : 'Connect');
  const hint = `${tx ? 'TX Mic/Headset' : 'RX Headset'} · ${action}`;
  return <button type="button" className={css.jack} aria-pressed={connected} title={hint} aria-label={hint}
    onClick={() => send({ type: 'connect', source: 'front', unit, key, value: !connected })}>
    <span />
    <svg viewBox="0 0 42 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4">
      <path d="M11 17v-5a10 10 0 0 1 20 0v5M12 12h3v8h-3zM27 12h3v8h-3z" />
      {tx && <path d="M11 16q0 6 8 6h4" />}
    </svg>
  </button>;
}

function Radio(radio: RadioProps) {
  const { unit, view: s, lang, state } = radio;
  const tx = unit === 'tx', powered = s[unit];
  // A save must follow a confirmed edit, never cover up a rejected command.
  const pending = useRef<{ from: number; type: Command['type'] } | null>(null);
  function commit(command: Command) {
    pending.current = { from: state.events.length, type: command.type };
    radio.send(command);
  }
  useEffect(() => {
    const request = pending.current;
    if (!request || state.events.length <= request.from) return;
    const result = state.events.slice(request.from).find(e => e.command.source === 'front' && e.command.unit === unit && e.command.type === request.type);
    if (!result) return;
    pending.current = null;
    if (result.accepted) radio.send({ type: 'main', unit, source: 'front' });
  }, [state.events, radio, unit]);
  const al = powered && applicable(radio).some(a => a.severity === 'alarm');
  const brightness = 0.55 + Number(state.values[unit + 'Brightness']) * 0.005;
  return <Rails kind={unit} name={model[unit]}>
    <RackDisplay commit={commit} key={`${powered}-${state.values[unit + 'Level']}-${state.values[unit + 'Single']}`} radio={radio} />
    {tx && <Hold ptt radio={radio} />}
    <Hold radio={radio} />
    <div className={css.bank} style={{ filter: `brightness(${brightness})` }}>
      <Lamp lang={lang} name={tx ? 'LOW' : 'SQ'} light={(tx ? s.low : s.sq) ? 'yellow' : 'off'} />
      <Lamp lang={lang} name="AL" light={al ? 'red' : 'off'} />
      <Lamp lang={lang} name="REM" light={remoteLamp(radio)} />
      <Lamp lang={lang} name="STBY" light={(tx ? s.txStandby : s.rxStandby) ? 'yellow' : 'off'} />
    </div>
    <Jack radio={radio} />
    <Vents n={tx ? 11 : 6} />
    {tx && <div className={css.out} style={{ filter: `brightness(${brightness})` }}>
      <Lamp lang={lang} name="OUT" light={s.keyed && s.watts > 0 ? 'yellow' : 'off'} />
      <Lamp lang={lang} name="SWR" light={s.tx && s.swr > 3 ? 'red' : 'off'} />
    </div>}
  </Rails>;
}

function Supply({ state, view, lang }: PanelProps) {
  const ac = view.psu && !view.alarms.some(a => a.id === 'ac');
  return <Rails kind="psu" name={String(state.values.psuModel)}>
    <Vents n={10} /><Vents n={10} />
    <div className={css.out}>
      <Lamp lang={lang} name="AC" light={ac ? 'yellow' : 'off'} />
      <Lamp lang={lang} name="ON" light={view.psu ? 'green' : 'off'} />
    </div>
  </Rails>;
}

export function Rack(props: PanelProps) {
  const [zoom, setZoom] = useState<Device | 'all'>('all');
  const vi = props.lang === 'vi';
  const buttons = { all: 'Rack', rx: model.rx, tx: model.tx, psu: String(props.state.values.psuModel) };
  return <div className={css.rack}>
    <div className={css.tools} role="group" aria-label={vi ? 'Phóng to mặt máy' : 'Zoom unit'}>
      {(['all', 'rx', 'tx', 'psu'] as const).map(k => <button type="button" key={k} aria-pressed={zoom === k}
        onClick={() => setZoom(k)}>{buttons[k]}</button>)}
      <details><summary>{vi ? 'Thao tác' : 'Controls'}</summary>
        {vi ? 'Nhấn núm để chuyển kênh, âm lượng, tần số, lưu kênh và độ sáng. Kéo núm lên/xuống, lăn chuột, dùng phím mũi tên hoặc −/+ để chỉnh. A: Menu · B: IP · C: SQ (RX). Trong menu: A/B di chuyển, C chọn, … hoặc Esc quay lại. Giữ nguồn 2 giây; giữ PTT để phát.'
          : 'Press the knob to cycle through recall, volume, frequency, store and intensity. Drag up/down, use the wheel, arrow keys or −/+ to adjust. A: Menu · B: IP · C: SQ (RX). In menus use A/B to move, C to select and … or Esc to return. Hold power for 2 seconds. Hold PTT to transmit.'}
      </details>
    </div>
    <div className={css.frame} data-zoom={zoom} key={props.state.runId}>
      {(zoom === 'all' || zoom === 'rx') && <Radio {...props} unit="rx" />}
      {(zoom === 'all' || zoom === 'tx') && <Radio {...props} unit="tx" />}
      {(zoom === 'all' || zoom === 'psu') && <Supply {...props} />}
    </div>
  </div>;
}
