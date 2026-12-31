'use client';

import { Activity, createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PanelProps } from './panel';
import type { Command, Unit } from './engine';
import { Hold, type RadioProps } from './RackControls';
import { RackDisplay } from './RackDisplay';
import { applicable, model } from './rackMenu';
import css from './rack.module.css';
import {SignalTrace} from './SignalTrace';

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

const Zoom = createContext<{ device: Device | 'all'; select?: (d: Device | 'all') => void }>({ device: 'all' });

function Rails({ kind, name, children }: { kind: Device; name: string; children: ReactNode }) {
  const { device, select } = useContext(Zoom);
  const focused = device === kind;
  return <section className={`${css.face} ${css[kind]}`} aria-label={`${title[kind]} ${name}`}>
    {select ? <button type="button" className={css.cap} aria-label={focused ? 'Rack' : name} title={focused ? 'Rack' : name}
      onClick={() => select(focused ? 'all' : kind)}>{title[kind]}</button> : <div className={css.cap}>{title[kind]}</div>}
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
      {tx ? <path d="M2 16v-5a8 8 0 0 1 16 0v5M2 11h3v7H2zM15 11h3v7h-3zM19 22l9-20M31 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM28 10v1a6 6 0 0 0 12 0v-1M34 17v4m-4 0h8" />
        : <path d="M11 17v-5a10 10 0 0 1 20 0v5M12 12h3v8h-3zM27 12h3v8h-3z" />}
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

// Compatibility for rack-only exercises: a TST task outside the Jotron face,
// never a physical soft key or an implicit grant to use RCMS.
function ExerciseAck({ state, view, lang, send }: PanelProps) {
  if (!state.allowedPanels?.includes('rack') || state.allowedPanels.includes('rcms')) return null;
  return view.alarms.map((alarm) => {
    const unit = alarm.unit === 'rx' || (alarm.unit === 'system' && !view.tx) ? 'rx' : 'tx';
    if (alarm.ack || !view[unit] || !state.events.some((e) => e.accepted && e.command.type === 'inspect' &&
      e.command.source === 'front' && e.command.key === alarm.id)) return null;
    return <button type="button" key={alarm.id}
      onClick={() => send({ type: 'ack', source: 'front', unit, key: alarm.id })}>
      TST · {lang === 'vi' ? 'Xác nhận' : 'Acknowledge'} · {alarm.title}
    </button>;
  });
}

export function Rack({ standalone, focusUnit, showTrace, ...props }: PanelProps & { standalone?: Device;focusUnit?:Device;showTrace?:boolean }) {
  const [zoom, setZoom] = useState<Device | 'all'>(focusUnit??'all');
  const [lastFocus, remember] = useState(focusUnit);
  if (lastFocus!==focusUnit) {remember(focusUnit);if(focusUnit)setZoom(focusUnit);}
  if (standalone) return <div className={css.rack}><div className={css.frame} data-zoom={standalone}>
    {standalone==='psu'? <Supply {...props}/> : <Radio key={props.state.runId} {...props} unit={standalone} />}
  </div><ExerciseAck {...props} /></div>;
  return <Zoom.Provider value={{ device: zoom, select: setZoom }}>
    <div className={css.rack}>
      <div className={css.frame} data-zoom={zoom} key={props.state.runId}>
        <Activity mode={zoom === 'all' || zoom === 'rx' ? 'visible' : 'hidden'}>
          <Radio key="rx" {...props} unit="rx" />
        </Activity>
        <Activity mode={zoom === 'all' || zoom === 'tx' ? 'visible' : 'hidden'}>
          <Radio key="tx" {...props} unit="tx" />
        </Activity>
        <Activity mode={zoom === 'all' || zoom === 'psu' ? 'visible' : 'hidden'}>
          <Supply key="psu" {...props} />
        </Activity>
      </div>
    </div>
    <ExerciseAck {...props} />
    {showTrace&&<SignalTrace {...props}/>}
  </Zoom.Provider>;
}
