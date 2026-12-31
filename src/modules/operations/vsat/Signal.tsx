"use client";
import { useEffect, useState } from "react";
import { indicated } from "./engine-alarms";
import { Diagram } from "./Diagram";
import { params } from "./engine";
import { objects, object } from "./objects";
import { advanceFlow, route } from "./flow";
import type { PanelProps } from "./panel";
import s from "./station.module.css";
export function Signal(p: PanelProps) {
  const { lang, state, view, select, selected, open } = p,
    en = lang === "en",
    chain = state.chain;
  const [track, follow] = useState(false),
    [visible, show] = useState(true);
  const [speed, rate] = useState(1),
    [time, setTime] = useState(state.now),
    [tour, go] = useState(-1);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (m?.matches) rate(0);
    };
    update();
    m?.addEventListener?.("change", update);
    return () => m?.removeEventListener?.("change", update);
  }, []);
  useEffect(() => {
    if (!speed || p.disabled) return;
    let frame = 0,
      last = performance.now();
    const step = (t: number) => {
      if (t - last >= 40) {
        const dt = Math.min(150, t - last) * speed;
        last = t;
        if (!document.hidden) setTime((prev) => prev + dt);
      }
      frame = requestAnimationFrame(step);
    };
    if (typeof requestAnimationFrame === "function")
      frame = requestAnimationFrame(step);
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [speed, p.disabled]);
  const [grant, setGrant] = useState(() =>
    advanceFlow(undefined, chain, view, state.now),
  );
  const gate = chain === "tdma" && Math.floor(time / 200) % 5 < view.allocated;
  if (grant.slot !== Math.floor(time / 200))
    setGrant(advanceFlow(grant, chain, { ...view, burst: gate }, time));
  const out = route(chain, "tx", view),
    walk = [...out, ...route(chain, "rx", view).slice(1)];
  const item = object(selected),
    alarms = item.status(view).filter(indicated);
  function inspect(id: string) {
    select(id);
    p.send({ type: "inspect", source: "diagram", key: id });
  }
  function visit(i: number) {
    go(i);
    follow(false);
    if (i >= 0) {
      select(walk[i]);
      rate(0);
    } else {
      rate(
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 1,
      );
    }
  }
  const drawing = {
    ...p,
    time,
    grant,
    gate,
    visible,
    track,
    select: (id: string) => {
      go(-1);
      inspect(id);
    },
  };
  return (
    <div className={s.signal}>
      <div className={s.plot}>
        <div className={s.tools}>
          {chain === "tdma" && (
            <span
              className={s.slots}
              role="img"
              aria-label={en ? "TDMA slots" : "Khe TDMA"}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <i
                  key={i}
                  data-grant={i < view.allocated}
                  data-active={grant.slot % 5 === i}
                >
                  {i + 1}
                </i>
              ))}
              <b>{gate ? "BURST" : en ? "WAIT" : "CHỜ"}</b>
            </span>
          )}
          <span className={s.legend}>
            <b>↑ {chain === "scpc" ? "SCPC" : "TDMA"}</b>{" "}
            <strong>↓ {chain === "scpc" ? "SCPC" : "TDM"}</strong>
          </span>
        </div>
        <Diagram {...drawing} />
        <div className={s.tools}>
          <button type="button" onClick={() => rate(speed ? 0 : 1)}>
            {speed ? (en ? "Pause" : "Tạm dừng") : en ? "Play" : "Chạy"}
          </button>
          <button
            type="button"
            aria-pressed={speed === 0.25}
            onClick={() => rate(speed === 0.25 ? 1 : 0.25)}
          >
            0.25×
          </button>
          <button
            type="button"
            onClick={() => {
              rate(0);
              setTime((t) => t + 125);
            }}
          >
            {en ? "Step" : "Từng bước"}
          </button>
          <button
            type="button"
            aria-pressed={visible}
            onClick={() => {
              show(!visible);
              follow(false);
            }}
          >
            {en ? "Packets" : "Gói tin"}
          </button>
          <button
            type="button"
            aria-pressed={track}
            onClick={() => {
              show(true);
              follow(!track);
              go(-1);
            }}
          >
            {en ? "Track TX" : "Bám gói TX"}
          </button>
          {tour < 0 ? (
            <button
              type="button"
              className={s.primary}
              onClick={() => visit(0)}
            >
              {en ? "Follow signal" : "Đi theo tín hiệu"}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!tour}
                onClick={() => visit(tour - 1)}
              >
                {en ? "Back" : "Trước"}
              </button>
              <span>
                {tour + 1}/{walk.length} · {tour < out.length ? "TX" : "RX"}
              </span>
              <button
                type="button"
                onClick={() => visit(tour === walk.length - 1 ? -1 : tour + 1)}
              >
                {tour === walk.length - 1
                  ? en
                    ? "Finish"
                    : "Kết thúc"
                  : en
                    ? "Next"
                    : "Tiếp"}
              </button>
              <button type="button" onClick={() => visit(-1)}>
                {en ? "Exit" : "Thoát"}
              </button>
            </>
          )}
        </div>
      </div>
      <aside className={s.info}>
        <select
          aria-label={en ? "Object" : "Đối tượng"}
          value={selected}
          onChange={(e) => {
            drawing.select(e.target.value);
            follow(false);
          }}
        >
          {objects(chain).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label(lang)}
            </option>
          ))}
        </select>
        <strong>{item.ports}</strong>
        <button type="button" onClick={() => inspect(selected)}>
          {en ? "Inspect" : "Kiểm tra"} · {item.label(lang)}
        </button>
        <p>{en ? item.en : item.vi}</p>
        <small>{item.ref}</small>
        <span>
          {view.paths.tx.includes(item.id)
            ? "TX " + (!state.allowed && view.stopTx === item.id ? "×" : "→")
            : ""}{" "}
          {view.paths.rx.includes(item.id)
            ? "RX " + (!state.allowed && view.stopRx === item.id ? "×" : "←")
            : ""}{" "}
          {view.backup[item.id] ? (en ? "Standby" : "Dự phòng") : ""}
        </span>
        {alarms.map((a) => (
          <span key={a.id} className={s.warn}>
            {en ? a.title : a.vi}
          </span>
        ))}
        <dl>
          {Object.entries(state.values)
            .filter(([k]) => picks[item.unit]?.includes(k))
            .map(([k, v]) => (
              <div key={k}>
                <dt>
                  {params.find((f) => f.key === k)?.[en ? "label" : "vi"] ?? k}
                </dt>
                <dd>
                  {typeof v === "boolean" ? (v ? "ON" : "OFF") : String(v)}
                </dd>
              </div>
            ))}
        </dl>
        <button type="button" onClick={() => open(item.panel)}>
          {en ? "Open" : "Mở"} ·{" "}
          {
            (
              {
                mp: "MP4100",
                cdm: "CDM",
                cel: "CEL Web",
                buc: "LPOD Web",
                nms: "NMS",
                rear: en ? "Wiring" : "Đấu nối",
                link: en ? "Link" : "Tuyến",
                rack: "Rack",
              } as Record<string, string>
            )[item.panel]
          }{" "}
          ↗
        </button>
      </aside>
    </div>
  );
}
const picks: Record<string, string[]> = {
  mp: ["clock", "timeslot", "crossConnect"],
  cdm: ["txFreq", "rxFreq", "modulation", "fec", "carrier"],
  cel: ["profile", "vlan", "cir", "mir", "tdmaSync"],
  buc: ["gain", "mute"],
  lnb: ["lnbPower", "drift"],
  weather: ["rain", "interference"],
  antenna: ["azimuth", "elevation", "polarization"],
};
