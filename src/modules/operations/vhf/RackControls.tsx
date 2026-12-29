'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Unit } from './engine';
import type { PanelProps } from './panel';
import css from './rack.module.css';

export type RadioProps = PanelProps & { unit: Unit };
const HOLD = 2000;

/** Hold ownership survives parent clock renders but not loss of focus or capture. */
export function Hold({ radio, ptt = false }: { radio: RadioProps; ptt?: boolean }) {
  const { unit, lang, send, view, state } = radio;
  const [down, setDown] = useState(false);
  const hold = useRef<{ id: string | number; at: number; from: number; fired: boolean; rejected: boolean } | null>(null);
  const dispatch = useRef(send);
  useLayoutEffect(() => { dispatch.current = send; }, [send]);
  useLayoutEffect(() => {
    const active = hold.current;
    if (!ptt || !active || state.events.length <= active.from) return;
    const result = state.events.slice(active.from).find(e => e.command.source === 'front' && e.command.type === 'press');
    if (result) active.rejected = !result.accepted;
  }, [ptt, state.events]);
  const disabled = ptt && !view.tx;
  useEffect(() => {
    function cancel() {
      if (!hold.current) return;
      const { rejected } = hold.current;
      hold.current = null;
      setDown(false);
      if (ptt && !rejected) dispatch.current({ type: 'release', source: 'front', unit });
    }
    const visibility = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel);
    window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', visibility);
      cancel();
    };
  }, [ptt, unit, disabled]);
  useEffect(() => {
    const active = hold.current;
    if (ptt || !active || active.fired || state.now - active.at < HOLD) return;
    active.fired = true;
    send({ type: 'power', unit, source: 'front', ms: HOLD });
  }, [state.now, unit, ptt, send]);
  function start(id: number | string) {
    if (hold.current || disabled) return;
    hold.current = { id, at: state.now, from: state.events.length, fired: false, rejected: false };
    setDown(true);
    if (ptt) send({ type: 'press', source: 'front', unit });
  }
  function stop(id?: number | string, released = false) {
    const active = hold.current;
    if (!active || (id !== undefined && active.id !== id)) return;
    hold.current = null;
    setDown(false);
    if (ptt && active.rejected) return;
    if (ptt) send({ type: 'release', source: 'front', unit });
    else if (released && !active.fired) send({ type: 'power', source: 'front', unit, ms: state.now - active.at });
  }
  const label = ptt ? 'PTT' : 'ON/OFF';
  const hint = ptt ? (lang === 'vi' ? 'Giữ để phát, nhả để dừng' : 'Hold to transmit, release to stop')
    : (lang === 'vi' ? 'Giữ 2 giây để bật/tắt' : 'Hold 2 seconds to switch power');
  return <button type="button" className={`${css.key} ${ptt ? css.ptt : css.power}`} title={hint}
    disabled={disabled} aria-label={`${unit.toUpperCase()} ${label} · ${hint}`} aria-pressed={down}
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (e.button !== 0 || hold.current) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      start(e.pointerId);
    }} onPointerUp={e => stop(e.pointerId, true)} onPointerCancel={e => stop(e.pointerId)}
    onLostPointerCapture={e => stop(e.pointerId)} onBlur={() => stop()}
    onKeyDown={e => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat) start(e.key);
      }
    }} onKeyUp={e => stop(e.key, true)}>
    <span /><strong>{label}</strong>
  </button>;
}

type EncoderProps = { radio: RadioProps; turn: (amount: number) => void; select: () => void };

export function Encoder({ radio: { unit, view, lang }, turn, select }: EncoderProps) {
  const knob = useRef<HTMLButtonElement>(null);
  const [angle, rotate] = useState(0);
  const drag = useRef<{ id: number; pos: number; centerX: number; centerY: number; horizontal: boolean; originY: number; radial: boolean; remainder: number } | null>(null);
  const moved = useRef(false);
  function step(n: number) {
    rotate(a => a + n * 18);
    turn(n);
  }
  const wheel = useRef(step);
  useLayoutEffect(() => { wheel.current = step; });
  useEffect(() => {
    const el = knob.current;
    const onWheel = (e: WheelEvent) => {
      if (!el || el.disabled || e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      wheel.current(e.deltaY < 0 ? 1 : -1);
    };
    el?.addEventListener('wheel', onWheel, { passive: false });
    return () => el?.removeEventListener('wheel', onWheel);
  }, []);
  const help = lang === 'vi' ? 'Giữ và rê trái để giảm, phải để tăng; nhấn để chọn' : 'Drag left to decrease, right to increase; press to select';
  const prefix = unit.toUpperCase();
  return <div className={css.encoder}>
    <button type="button" className={css.knob} disabled={!view[unit]} ref={knob}
      title={help} aria-label={`${prefix} Scroll/Select · ${help}`}
      onClick={e => { if (!moved.current || e.detail === 0) select(); moved.current = false; }}
      onPointerDown={e => {
        if (e.button !== 0 || drag.current) return;
        moved.current = false;
        const rect = e.currentTarget.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        const x = e.clientX - centerX, y = e.clientY - centerY;
        // Mouse travel always turns the shaft the same way, even below its centre.
        const horizontal = e.pointerType === 'mouse';
        const radial = !horizontal && Math.hypot(x, y) > rect.width / 4;
        drag.current = { id: e.pointerId, centerX, centerY, horizontal, originY: e.clientY, radial, remainder: 0,
          pos: radial ? Math.atan2(y, x) : horizontal ? e.clientX : e.clientX - e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }} onPointerMove={e => {
        const start = drag.current;
        if (!start || e.pointerId !== start.id) return;
        if (start.radial) {
          // Keep the centre fixed and unwrap +/-π so a full turn never jumps backwards.
          const x = e.clientX - start.centerX, y = e.clientY - start.centerY;
          if (Math.hypot(x, y) < 5) return;
          const pos = Math.atan2(y, x), delta = pos - start.pos;
          start.pos = pos;
          start.remainder += Math.atan2(Math.sin(delta), Math.cos(delta)) * 10 / Math.PI;
          const detents = Math.trunc(start.remainder);
          if (detents) { moved.current = true; start.remainder -= detents; step(detents); }
          return;
        }
        const delta = (start.horizontal ? e.clientX : e.clientX - e.clientY) - start.pos;
        if (start.horizontal && (Math.abs(delta) >= 5 || Math.abs(e.clientY - start.originY) >= 5)) moved.current = true;
        const n = Math.trunc(delta / 12);
        if (n) { moved.current = true; start.pos += n * 12; step(n); }
      }} onLostPointerCapture={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onPointerUp={() => { drag.current = null; }}
      onKeyDown={e => {
        if (['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(e.key)) {
          e.preventDefault();
          step(e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1);
        }
      }}>
      <span style={{ transform: `rotate(${angle}deg)` }} />
    </button>
  </div>;
}
