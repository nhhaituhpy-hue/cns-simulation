import {
  laneOffset,
  type Grant,
  directions,
  route,
  cutoff,
  packets,
  type Direction,
} from "./flow";
import { indicated } from "./engine-alarms";
import { object } from "./objects";
import type { PanelProps } from "./panel";
import s from "./station.module.css";
export type Drawing = PanelProps & {
  time: number;
  grant: Grant;
  gate: boolean;
  visible: boolean;
  track: boolean;
};
export function Diagram(p: Drawing) {
  const { state, view, lang, selected, select } = p;
  const chain = state.chain;
  function row(d: Direction) {
    const path = route(chain, d, view),
      end = cutoff(chain, d, view),
      // Assigned cases show traffic loss, not an oracle for where it stops.
      interrupted = !!state.allowed && end < path.length,
      reverse = d === "rx",
      span = 112,
      w = path.length * span;
    const x = (i: number) => span * (reverse ? path.length - i - 0.5 : i + 0.5);
    const y = (i: number) => 70 + laneOffset(path[i], view) * 26;
    return (
      <div key={d}>
        <div className={s.key} data-dir={d}>
          {reverse ? "← RX" : "TX →"} ·{" "}
          {chain === "scpc"
            ? "SCPC · E1"
            : reverse
              ? "TDM · IP"
              : `TDMA · IP · ${p.gate ? "BURST" : lang === "vi" ? "CHỜ" : "WAIT"} · Q ${view.queue}`}
        </div>
        <div className={s.lane} style={{ width: w }}>
          <svg width={w} height="90" aria-hidden="true">
            {path.slice(1).map((id, i) => (
              <path
                key={id}
                stroke={
                  interrupted || i >= end ? "#354961" : d === "tx" ? "#27cce7" : "#f8a857"
                }
                d={`M${x(i)} 57V${y(i)}L${x(i + 1)} ${y(i + 1)}V57`}
                fill="none"
                strokeWidth="2"
              />
            ))}
            {p.visible && !interrupted &&
              packets(chain, d, view, p.time, p.grant).map((q, index) => (
                <circle
                  key={q.id}
                  cx={x(q.index + q.fraction)}
                  cy={
                    y(q.index) * (1 - q.fraction) + y(q.index + 1) * q.fraction
                  }
                  r={p.track && !reverse && index === 0 ? 8 : q.radius}
                  fill={q.color}
                  stroke={p.track && !reverse && index === 0 ? "white" : "none"}
                />
              ))}
          </svg>
          {path.map((id, i) => {
            const item = object(id);
            return (
              <button
                key={id}
                type="button"
                style={{ left: x(i) - 52 }}
                aria-pressed={selected === id}
                onClick={() => select(id)}
                data-stop={(!interrupted && i === end) || item.status(view).some(indicated)}
                data-idle={interrupted || i > end}
              >
                {item.label(lang)}
                {view.backup[id] ? " · B" : ""}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <section
      className={s.diagram}
      aria-label={lang === "vi" ? "Sơ đồ khối VSAT" : "VSAT block diagram"}
      tabIndex={0}
    >
      {directions.map(row)}
    </section>
  );
}
