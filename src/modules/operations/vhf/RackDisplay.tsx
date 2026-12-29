'use client';

import { useState, type ReactNode } from 'react';
import { levels, type Command, type Value } from './engine';
import { Encoder, type RadioProps } from './RackControls';
import { adjust, applicable, byKey, ch, cycle, isIP, menu, mhz, quickKeys, rank, valueText } from './rackMenu';
import css from './rack.module.css';

type Mode = 'home' | 'menu' | 'quick' | 'ip' | 'edit' | 'pin' | 'access' | 'alarm' | 'detail';
type Cursor = {
  mode: Mode; path: number[]; index: number; quick: string; value: Value; digit: number; pin: string; id: string; input?: string;
};
const home: Cursor = { mode: 'home', path: [], index: 0, quick: '', value: '', digit: 0, pin: '', id: '' };
const letters = ['A', 'B', 'C'];
const actions = ['▲', '▼', '↵'];
const move = ['◀', '▶', '↵'];

function digitText(text: string, selected: number, sep = '') {
  return text.split(sep).map((char, i) => <span key={i}>{i > 0 && sep}{i === selected ? <u>{char}</u> : char}</span>);
}

function Network({ radio, page }: { radio: RadioProps; page: number }) {
  const { unit, state: { values: v } } = radio;
  const n = page + 1;
  return <><b>Network IPv4</b><div>LAN{n}: {v[(unit === 'rx' ? 'rxIp' : 'ip') + n]}</div>
    <div>Mask: {v[unit + 'Mask' + n]}</div><div>DGW: {v[unit + 'Gateway']}</div></>;
}

/** Only the cursor and unconfirmed edits are local. The display, lamps and saved
 * values always follow the engine, including changes made on another panel. */
export function RackDisplay({ radio, commit }: { radio: RadioProps; commit: (c: Command) => void }) {
  const { unit: u, state, view, send, lang } = radio;
  const v = state.values, tx = u === 'tx', prefix = u.toUpperCase();
  const enabled = view[u];
  const tr = (en: string, vi: string) => lang === 'vi' ? vi : en;
  const [cur, set] = useState(home);
  const { mode, path, index, quick, digit, value, pin } = cur;
  const change = (patch: Partial<Cursor>) => set({ ...cur, ...patch });
  const channels = state.channels[u];
  const freq = v[u + 'Frequency'];
  const service = v[u + 'Service'];
  const standby = tx ? view.txStandby : view.rxStandby;
  const supply = tx ? view.txSource : view.rxSource;
  const boot = tx ? view.txBoot : view.rxBoot;
  const quickList = quickKeys(radio);
  const editingFrequency = quick === u + 'Frequency';
  const channel = quick === 'recall' || quick === 'store';
  const quickParam = byKey(quick);
  const root = menu(radio);
  const folder = path.reduce((node, i) => node.list?.[i] ?? node, root);
  const items = folder.list ?? [];
  const item = items[index];
  const param = item?.param;
  const alarm = mode === 'alarm' ? applicable(radio).find(a => a.id === cur.id) : undefined;
  const last = state.events.at(-1);
  const volume = mode === 'home' && last?.accepted && last.command.source === 'front' && last.command.unit === u &&
    last.command.key === (tx ? 'txVolume' : 'speakerVolume') && state.now - last.at < 2000 ? byKey(last.command.key) : null;
  const rows = [...items, { label: '...' }];
  const offset = Math.max(0, Math.min(index - 1, rows.length - 4));
  const refused = last && last.command.source === 'front' && last.command.unit === u && !last.accepted && state.now - last.at < 3500;
  const setValue = (key: string, val: Value) => send({ type: 'set', unit: u, source: 'front', key, value: val });
  function main() {
    send({ type: 'main', unit: u, source: 'front' });
    set(home);
  }
  function back() {
    if (mode === 'menu' && path.length) {
      set({ ...home, mode: 'menu', index: path[path.length - 1], path: path.slice(0, -1) });
    } else if (mode === 'menu' || mode === 'quick' || mode === 'ip') main();
    else if (mode !== 'home') set({ ...home, mode: 'menu', path, index: Math.min(index, items.length) });
  }
  function advance() {
    const next = quickList[quickList.indexOf(quick) + 1];
    if (!next) return main();
    const matches = channels.indexOf(Number(freq));
    const start = matches >= 0 ? matches : Math.max(0, channels.findIndex(x => x > 0));
    set({ ...home, mode: 'quick', quick: next, index: next === 'recall' ? start : 0, digit: 4, value: v[next] ?? '' });
  }
  function turn(n: number) {
    if (!enabled) return;
    if (mode === 'menu') change({ index: cycle(index + n, rows.length) });
    if (mode === 'ip') change({ index: cycle(index + n, 2) });
    if (mode === 'access') change({ index: cycle(index + n, levels.length) });
    if (mode === 'pin') {
      const digits = pin.padEnd(4, '0').split('');
      const next = cycle((digits[digit] === '–' ? 10 : Number(digits[digit])) + n, 11);
      digits[digit] = next === 10 ? '–' : String(next);
      change({ pin: digits.join(''), input: undefined });
    }
    if (mode === 'edit' && param) change({ value: adjust(param, value, n, digit), input: undefined });
    if (mode === 'quick' && channel) {
      const options = channels.map((_, i) => i).filter(i => quick === 'store' || channels[i] > 0);
      if (options.length) change({ index: options[cycle(options.indexOf(index) + n, options.length)] });
    }
    if (mode === 'quick' && quickParam) {
      if (editingFrequency) change({ value: adjust(quickParam, value, n, digit) });
      else setValue(quick, adjust(quickParam, v[quick], n, 0));
    }
    if (mode === 'home') {
      const p = byKey(tx ? 'txVolume' : 'speakerVolume');
      if (p) setValue(p.key, adjust(p, v[p.key], n, 0));
    }
  }
  function enter() {
    if (!item) return back();
    if (item.list) change({ path: [...path, index], index: 0 });
    else if (item.pin) change({ mode: 'pin', pin: '0000', digit: 0 });
    else if (item.alarm) {
      send({ type: 'inspect', unit: u, key: item.alarm.id, source: 'front' });
      change({ mode: 'alarm', id: item.alarm.id });
    } else if (param) change({ mode: 'edit', value: v[param.key], digit: 0 });
    else change({ mode: 'detail' });
  }
  // Pressing the encoder advances the quick cycle, C commits and exits it.
  function select(knob = true) {
    if (!enabled) return;
    switch (mode) {
      case 'home': return advance();
      case 'quick':
        if (knob) {
          if (editingFrequency && value !== freq) setValue(quick, value);
          return advance();
        }
        if (channel && (quick === 'store' || channels[index])) {
          commit({ type: quick === 'store' ? 'store' : 'recall', value: index + 1, unit: u, source: 'front' });
        } else if (editingFrequency && value !== freq) {
          commit({ type: 'set', unit: u, source: 'front', key: quick, value });
        } else return main();
        return set(home);
      case 'menu': return enter();
      case 'edit':
        if (param) setValue(param.key, value);
        return back();
      case 'pin': return change({ mode: 'access', index: rank(radio) });
      case 'access':
        commit({ type: 'access', unit: u, source: 'front', pin: cur.input ?? pin.replace(/–+$/, ''), value: levels[index] });
        return set(home);
      case 'alarm':
        if (alarm && !alarm.ack && !knob) send({ type: 'ack', source: 'front', unit: u, key: alarm.id });
        return back();
      default: return back();
    }
  }
  function soft(i: number) {
    if (mode === 'home') {
      if (i === 0) change({ mode: 'menu' });
      if (i === 1) change({ mode: 'ip' });
      if (i === 2 && !tx) commit({ type: 'set', source: 'front', unit: u, key: 'squelch', value: !v.squelch });
      return;
    }
    if (i === 2) return select(false);
    if (mode === 'menu') return turn(i === 0 ? -1 : 1);
    if (mode === 'alarm' || mode === 'detail') return back();
    if (mode === 'quick' && quick === 'store' && i === 1) {
      send({ type: 'store', key: 'clear', source: 'front', unit: u, value: index + 1 });
      return;
    }
    if (mode === 'pin' || editingFrequency || (mode === 'edit' && param && isIP(param))) {
      change({ input: undefined, digit: cycle(digit + (i ? 1 : -1), editingFrequency ? 5 : 4) });
    } else turn(i ? -1 : 1);
  }

  let labels = actions;
  let body: ReactNode;
  if (mode === 'menu') {
    body = <><b>{folder.label}</b>
      {!items.length && <div>{folder.label === 'Alerts' ? 'No alerts' : 'No alarms'}</div>}
      {rows.slice(offset, offset + 4).map((row, i) => <div className={css.row} key={row.label + i}
        data-selected={offset + i === index} title={row.label}>
        <span>{row.label}</span>{'list' in row && row.list ? '►' : null}
      </div>)}
    </>;
  } else if (mode === 'ip') {
    body = <Network radio={radio} page={index} />;
  } else if (mode === 'pin') {
    labels = move;
    body = <><b>Menu PIN code</b><div className={css.big}>{digitText(cur.input !== undefined ? '•'.repeat(cur.input.length).padEnd(4, '–') : pin.split('').map((d, i) => i === digit || d === '–' ? d : '•').join(''), digit)}</div></>;
  } else if (mode === 'access') {
    body = <><b>Access control</b><div className={css.readout}>{levels[index]}</div></>;
  } else if (mode === 'alarm') {
    labels = ['Back', '', alarm && !alarm.ack ? 'ACK' : '↵'];
    body = <><b>{alarm?.module ?? 'Bite system'}</b><div className={css.readout}>{alarm?.title ?? 'Cleared'}</div>{alarm?.ack && 'ACK'}</>;
  } else if (mode === 'detail') {
    labels = ['Back', '', '↵'];
    body = <><b>{item?.label}</b><div className={css.readout}>{item?.info}</div></>;
  } else if (mode === 'edit' && param) {
    if (isIP(param)) labels = move;
    body = <><b>{item.label}</b><div className={css.readout}>{isIP(param) ? digitText(String(value), digit, '.') : cur.input !== undefined ? `${cur.input} ${param.suffix ?? ''}` : valueText(param, value)}</div>
      <div>{param.fidelity === 'stored-only' ? tr('Stored only', 'Chỉ lưu') : param.min !== undefined ? `${param.min} … ${param.max} ${param.suffix}` : ''}</div></>;
  } else {
    labels = tx ? ['Menu', '', ''] : ['Menu', '', v.squelch ? 'SQ' : 'SQ off'];
    if (volume) labels = [];
    if (quick) labels = channel ? [ch(index + 1), quick === 'recall' ? mhz(channels[index]) : channels[index] ? 'Clear' : '', quick === 'recall' ? 'RCL' : 'Store'] : editingFrequency ? move : [];
    const text = mhz(editingFrequency ? value : freq);
    body = <><div className={css.flags}><span>{supply === 'DC' && 'DC'}</span>
      <span>{service ? 'Service' : standby ? 'STBY' : tx && view.timeout ? 'Timeout' : ''}</span>
      <span>{supply === 'AC' && 'AC'}</span></div>
      <div className={css.big}>{editingFrequency ? digitText(text, [1, 2, 4, 5, 6][digit]) : text}</div>
      <div className={css.am}>AM</div>
      {volume && <div className={css.meter}>{volume.label} <meter min={0} max={100} value={Number(v[volume.key])} /> {v[volume.key]}</div>}
      {quickParam && !editingFrequency && <div className={css.meter}>{quickParam.label} <meter min={0} max={100} value={Number(v[quick])} /> {v[quick]}</div>}
      {quick === 'recall' && !channels[index] && <div>CH: No channels</div>}
    </>;
  }
  const help = [tr('Menu / Up', 'Menu / Lên'), tr('IP / Down', 'IP / Xuống'), tx ? tr('Enter', 'Chọn') : tr('Squelch / Enter', 'Squelch / Chọn')];
  const label = `${prefix} ${tr('display', 'màn hình')}`;
  const brightness = Number(v[u + 'Brightness']);
  return <div className={css.interface} onKeyDown={e => {
    if (!enabled) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); }
    if (mode === 'edit' && param && typeof param.default === 'number' && !param.options && /^[0-9.,-]$/.test(e.key)) {
      const input = (cur.input ?? '') + e.key.replace(',', '.');
      if (/^-?\d{0,6}(?:\.\d{0,4})?$/.test(input)) change({ input, value: Number.isFinite(Number(input)) ? Number(input) : value });
    }
    if (mode === 'pin' && /^\d$/.test(e.key)) {
      const input = cur.input?.length === 4 ? e.key : (cur.input ?? '') + e.key;
      change({ input, pin: input.padEnd(4, '–'), digit: input.length % 4 });
    }
    if (mode === 'pin' && e.key === 'Backspace') {
      e.preventDefault();
      const input = (cur.input ?? '').slice(0, -1);
      change({ input, pin: input.padEnd(4, '–'), digit: input.length });
    }
  }}>
    <div className={css.display} aria-label={label} role="group" aria-live="polite" aria-atomic="true">
      {enabled ? <div className={css.screen} style={{ opacity: 0.6 + brightness / 250 }}>
        {body}
        {labels.length > 0 && <div className={css.labels} data-channel={channel}>{labels.map((l, i) => <span key={i}>{l}</span>)}</div>}
      </div> : boot && <div className={css.start}>JOTRON</div>}
    </div>
    {letters.map((key, i) => <button type="button" className={`${css.key} ${css[key]}`} key={key}
      disabled={!enabled || (mode === 'home' && tx && i === 2)} title={`${key} · ${labels[i] || help[i]}`}
      aria-label={`${prefix} ${key} · ${labels[i] || help[i]}`} onClick={() => soft(i)}><span>{key}</span></button>)}
    <Encoder radio={radio} turn={turn} select={select} />
    {mode !== 'home' && <button type="button" className={css.back} onClick={back} aria-label={`${prefix} ${tr('Back', 'Quay lại')}`}>← {tr('Back', 'Lùi')}</button>}
    {refused && <div className={css.rejected} role="status">{tr('Rejected', 'Từ chối')}: {last.reason}</div>}
  </div>;
}
