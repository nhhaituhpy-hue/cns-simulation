"use client";
import { useEffect, useState } from "react";
import type { PanelProps } from "./panel";
import type { Snapshot } from "./engine";
import s from "./geo.module.css";

// Image-space training anchors from the approved 1920 × 1080 composition.
// No station coordinates or network addresses are used here.
const spots = {
  sat: [50.2, 24.5],
  city: [47.14, 77.25],
  song: [60.2, 71.8],
  truong: [64.5, 79.2],
} as const;
type Key = keyof typeof spots;
const ground = ["city", "song", "truong"] as const;
const descriptions = {
  sat: [
    "Vệ tinh địa tĩnh đứng yên tương đối với các trạm mặt đất. Bộ phát đáp nhận tín hiệu đường lên và chuyển tiếp xuống trạm đích.",
    "The GEO satellite stays stationary relative to the ground stations. Its transponder relays the uplink to the receiving station.",
  ],
  city: [
    "Trạm đất liền nhận đường xuống, giải điều chế và chuyển dữ liệu tới mạng LAN hoặc dịch vụ E1. Ở chế độ TDMA, đây là trạm trung tâm cấp khe.",
    "The mainland hub demodulates the downlink for LAN or E1 services. In TDMA mode it assigns return slots.",
  ],
  song: [
    "BUC đổi tần và khuếch đại tín hiệu từ trạm đảo trước khi phát qua anten. Chiều thu đi qua LNB.",
    "The island BUC upconverts and amplifies the signal for the antenna. The return signal passes through the LNB.",
  ],
  truong: [
    "Trạm đảo kết nối với TP. Hồ Chí Minh qua GEO. Tín hiệu thu đi từ anten qua LNB về modem hoặc bộ định tuyến.",
    "The island connects to Ho Chi Minh City via GEO. The antenna feeds the receive signal through the LNB to the modem or router.",
  ],
  scpc: [
    "Hai chiều truyền liên tục giữa trạm đảo và TP. Hồ Chí Minh qua vệ tinh địa tĩnh.",
    "Continuous carriers connect the islands and Ho Chi Minh City in both directions via GEO.",
  ],
  tdma: [
    "TDM phát liên tục từ trạm trung tâm. Các trạm đảo phát cụm TDMA màu vàng theo khe được cấp.",
    "The hub transmits continuous TDM. Island stations return gold TDMA bursts in their assigned slots.",
  ],
};
export function geoStatus(v: Snapshot) {
  return !v.lock
    ? "UNLOCK"
    : !v.service || v.margin < 2 || v.loss > 0
      ? "DEGRADED"
      : "LOCK";
}
// One visual second per hop; preserve the engine's 5 × 200 ms frame.
export function geoBursts(time: number, allocated: number, up: boolean) {
  const local = time - (up ? 0 : 1000);
  const frame = Math.floor(local / 1000) * 1000;
  const phases: number[] = [];
  for (const origin of [frame - 1000, frame])
    for (let slot = 0; slot < allocated; slot++)
      for (const delay of [0, 34, 68]) {
        const age = local - origin - slot * 200 - delay;
        if (age >= 0 && age < 1000) phases.push(age / 1000);
      }
  return phases;
}
export function Geo(p: PanelProps & { training: boolean }) {
  const { lang, view, state, send, disabled } = p,
    en = lang === "en",
    tdma = state.chain === "tdma";
  const [light, reduce] = useState(false);
  const [focus, choose] = useState<Key | null>(null),
    [speed, setSpeed] = useState(1),
    [paused, pause] = useState(false),
    [clock, step] = useState(0);
  const names: Record<Key, string> = {
    sat: en ? "GEO satellite" : "Vệ tinh GEO",
    city: en ? "Ho Chi Minh City" : "TP. Hồ Chí Minh",
    song: "Song Tử Tây",
    truong: "Trường Sa Lớn",
  };
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (m?.matches) {
        pause(true);
        reduce(true);
      }
    };
    update();
    m?.addEventListener?.("change", update);
    return () => m?.removeEventListener?.("change", update);
  }, []);
  useEffect(() => {
    if (paused || disabled || typeof requestAnimationFrame === "undefined")
      return;
    let frame = 0,
      previous = performance.now();
    const run = (t: number) => {
      if (t - previous >= (light ? 80 : 30)) {
        const elapsed = Math.min(120, t - previous) * speed;
        previous = t;
        if (!document.hidden) step((old) => old + elapsed);
      }
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [paused, speed, disabled, light]);
  const status = geoStatus(view),
    rain = Number(state.values.rain),
    point = Number(state.values.azimuth) - 180;
  const paths = ground.map((id) => ({
    id,
    x: spots[id][0] * 19.2,
    y: spots[id][1] * 10.8,
  }));
  const sx = spots.sat[0] * 19.2,
    sy = spots.sat[1] * 10.8;
  const quality = Math.min(1, Math.max(0.08, (view.margin + 1) / 7));
  // The islands illustrate one TST profile; they do not double its measured traffic.
  // Phase is a presentation clock; pausing cannot freeze the assessment timer.
  const budget = light
    ? 3
    : Math.max(
        3,
        Math.round(5 + quality * 8 * Math.min(1, view.throughput / 1024)),
      );
  const t = clock / 1000;
  const dots = paths.flatMap(({ id, x, y }, n) =>
    (["tx", "rx"] as const).flatMap((dir) => {
      const outbound = dir === "tx",
        up = outbound !== (id === "city"),
        burst = tdma && outbound;
      if (
        (outbound ? view.stopTx : view.stopRx) ||
        (!view.lock && view.stopTx) ||
        (burst && !view.allocated)
      )
        return [];
      const color = burst ? "#ffe095" : outbound ? "#93efff" : "#c4fff1";
      const phases = burst
        ? geoBursts(clock, view.allocated, up).filter(
            (_, i) => !light || i % 3 === 0,
          )
        : Array.from(
            { length: budget },
            (_, i) => (t * 0.142 + i / budget + n * 0.19) % 1,
          );
      return phases.map((phase, i) => {
        const f = up ? phase : 1 - phase,
          tail = up ? Math.max(0, f - 0.033) : Math.min(1, f + 0.033);
        const headX = x + (sx - x) * f,
          headY = y + (sy - y) * f;
        return (
          <g
            key={`${id}-${dir}-${i}`}
            data-packet={burst ? "burst" : dir}
            opacity={0.74 + 0.25 * quality}
          >
            <line
              x1={x + (sx - x) * tail}
              y1={y + (sy - y) * tail}
              x2={headX}
              y2={headY}
              stroke={color}
              strokeOpacity=".65"
              strokeWidth="2.4"
            />
            <circle cx={headX} cy={headY} r="6" fill={color} opacity=".23" />
            <circle
              cx={headX}
              cy={headY}
              r={burst ? 3.1 : 2.6}
              fill={burst ? color : "white"}
            />
          </g>
        );
      });
    }),
  );
  return (
    <section className={s.screen} data-light={light} aria-label="VSAT GEO">
      <div className={s.viewport}>
        <div className={s.frame}>
          <svg className={s.path} viewBox="0 0 1920 1080" aria-hidden="true">
            {paths.map(({ id, x, y }) => (
              <line
                data-beam={id}
                key={id}
                x1={sx}
                y1={sy}
                x2={x}
                y2={y}
                stroke="#9befff"
                vectorEffect="non-scaling-stroke"
                strokeWidth="1.1"
                opacity={status === "UNLOCK" ? 0.14 : 0.4 + quality * 0.42}
              />
            ))}
            {dots}
            {Array.from(
              { length: Math.min(light ? 15 : 150, Math.round(rain * 13)) },
              (_, i) => {
                const x = 1030 + ((i * 137) % 422),
                  y = 523 + ((i * 113 + t * 175) % 322);
                return (
                  <line
                    key={i}
                    x1={x}
                    y1={y}
                    x2={x - 4}
                    y2={y + 15}
                    stroke="#c1eaff"
                    strokeWidth="1.4"
                    opacity=".5"
                  />
                );
              },
            )}
          </svg>
          {(["sat", ...ground] as const).map((id) => (
            <button
              key={id}
              type="button"
              data-site={id}
              aria-pressed={id === focus}
              className={s.spot}
              style={{ left: `${spots[id][0]}%`, top: `${spots[id][1]}%` }}
              onClick={() => choose(id)}
            >
              <span>{names[id]}</span>
            </button>
          ))}
        </div>
        <div className={s.title}>
          <strong>VSAT GEO</strong>
          <span>{en ? "Simulation" : "Mô phỏng"} · TST</span>
        </div>
      </div>
      <aside className={s.info} aria-live="polite">
        <h2>{focus ? names[focus] : tdma ? "TDM/TDMA" : "SCPC"}</h2>
        <p>{descriptions[focus ?? state.chain][en ? 1 : 0]}</p>
        <dl>
          {[
            ["Eb/No", view.ebNo + " dB"],
            ["C/N", view.cn + " dB"],
            [en ? "Traffic" : "Lưu lượng", view.throughput + " kb/s"],
            [en ? "Status" : "Trạng thái", status],
          ].map(([k, value]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd data-status={value}>{value}</dd>
            </div>
          ))}
        </dl>
      </aside>
      <div className={s.controls}>
        <button type="button" onClick={() => pause(!paused)}>
          {paused ? (en ? "Resume" : "Chạy tiếp") : en ? "Pause" : "Tạm dừng"}
        </button>
        <button
          type="button"
          aria-pressed={light}
          onClick={() => reduce(!light)}
          title={
            en
              ? "Reduce effects on slower devices"
              : "Giảm hiệu ứng khi máy yếu"
          }
        >
          {en ? "Light 2D mode" : "Chế độ 2D nhẹ"}
        </button>
        {!p.training && (
          <>
            <label>
              {en ? "Rain" : "Mưa"}
              <input
                type="range"
                aria-label={en ? "Rain" : "Mưa"}
                min="0"
                max={Math.max(16, rain)}
                step="0.1"
                value={rain}
                onChange={(e) =>
                  send({
                    type: "set",
                    key: "rain",
                    source: "trainer",
                    value: e.target.valueAsNumber,
                  })
                }
              />
              <output>{rain} dB</output>
            </label>
            <label>
              {en ? "Antenna offset" : "Lệch anten"}
              <input
                type="range"
                aria-label={en ? "Antenna offset" : "Lệch anten"}
                min={Math.min(0, point)}
                max={Math.max(4, point)}
                step="0.1"
                value={point}
                onChange={(e) =>
                  send({
                    type: "set",
                    key: "azimuth",
                    source: "diagram",
                    value: Number((180 + e.target.valueAsNumber).toFixed(1)),
                  })
                }
              />
              <output>{Number(point.toFixed(1))}°</output>
            </label>
          </>
        )}
        <label>
          {en ? "Speed" : "Tốc độ"}
          <input
            type="range"
            aria-label={en ? "Speed" : "Tốc độ"}
            min="0.2"
            max="2.2"
            step="0.1"
            value={speed}
            onChange={(e) => setSpeed(e.target.valueAsNumber)}
          />
          <output>{speed}×</output>
        </label>
      </div>
    </section>
  );
}
