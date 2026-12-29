import { useState, useRef, Fragment } from "react";
import type { PanelProps } from "./panel";
import { frequency } from "./engine";
import { alarmTitle } from "./RemoteLog";
import { paths, type UnitId, type Flow } from "./signalPaths";
import css from "./wiring.module.css";
export type Panel =
  "rack" | "rear" | "diagram" | "rcms" | "mdt" | "rrc" | "vcs";
export { Rear } from "./Rear";
type Props = PanelProps & {
  open: (panel: Panel, unit?: UnitId) => void;
  panels?: readonly Panel[];
};
export function Diagram({ panels, open, ...props }: Props) {
  const detail = useRef<HTMLElement>(null);
  const { state, lang, send, view: v } = props;
  const a = state.values;
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [selected, pick] = useState("pa");
  const [lane, filter] = useState(-1);
  const rows = paths(props);
  const nodes = rows.flatMap((r) => r.blocks);
  const current = nodes.find((n) => n.id === selected) ?? nodes[0];
  const status: Record<Flow, string> = {
    normal: t("Sẵn sàng", "Ready"),
    live: t("Hoạt động", "Active"),
    off: t("Ngắt", "Off"),
    standby: t("Chờ", "Standby"),
    alarm: t("Báo động", "Alarm"),
  };
  const labels: Record<Panel, string> = {
    rack: t("Đến mặt máy", "Open rack"),
    rear: t("Kiểm tra cáp", "Check wiring"),
    rcms: "RCMS",
    mdt: "MDT",
    rrc: "RRC",
    vcs: "VCS",
    diagram: "",
  };
  const unit = current.unit;
  const khz = unit && unit !== "psu" ? Number(a[unit + "Frequency"]) : 0;
  const freq = frequency(khz);
  const routes: Panel[] = ["rack", "rear", "rcms", "mdt", "rrc", "vcs"];
  function choose(id: string) {
    pick(id);
    const el = detail.current;
    if (el && el.parentElement && el.parentElement.clientWidth < 885) {
      el.scrollIntoView?.({ block: "start", behavior: "instant" });
      el.focus({ preventScroll: true });
    }
    send({ type: "inspect", source: "diagram", key: id });
  }
  return (
    <section
      className={css.diagram}
      aria-label={t("Sơ đồ khối VHF", "VHF block diagram")}
    >
      <div
        className={css.filter}
        role="group"
        aria-label={t("Tuyến tín hiệu", "Signal paths")}
      >
        {[t("Tất cả", "All"), ...rows.map((r) => r.name)].map((name, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={lane === i - 1}
            onClick={() => {
              filter(i - 1);
              if (i && !rows[i - 1].blocks.includes(current))
                pick(rows[i - 1].blocks[0].id);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className={css.flow}>
        {rows.map(({ name, blocks, edges }, i) =>
          lane !== -1 && lane !== i ? null : (
            <div
              role="group"
              aria-label={name}
              className={css.lane}
              key={blocks[0].id}
            >
              <h3>{name}</h3>
              <div className={css.row}>
                {blocks.map((n, j) => {
                  const prev = blocks[j - 1];
                  const wire = edges[j - 1];
                  const line = !wire
                    ? "none"
                    : wire === "off"
                      ? "lost"
                      : "path";
                  const tone =
                    wire && wire !== "off"
                      ? n.status === "alarm" || prev.status === "alarm"
                        ? "alarm"
                        : n.status === "standby" || prev.status === "standby"
                          ? "standby"
                          : wire
                      : wire;
                  return (
                    <Fragment key={n.id}>
                      {j > 0 &&
                        (wire ? (
                          <svg
                            className={css.edge}
                            data-edge={`${prev.id}:${n.id}`}
                            data-state={tone}
                            viewBox="0 0 28 16"
                            role="img"
                            aria-label={`${prev.title} → ${n.title} · ${status[tone!]}`}
                          >
                            <path d="M0 8H24" />
                            <path d="m18 2 8 6-8 6" />
                          </svg>
                        ) : (
                          <i className={css.break} aria-hidden="true" />
                        ))}
                      <button
                        type="button"
                        data-state={n.status}
                        data-line={line}
                        data-block={n.id}
                        aria-pressed={current.id === n.id}
                        aria-label={`${n.title} · ${n.value} · ${status[n.status]}`}
                        onClick={() => choose(n.id)}
                      >
                        <strong>{n.title}</strong>
                        <span>{n.status === "standby" ? "STBY" : n.value}</span>
                      </button>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          ),
        )}
        <div className={css.legend}>
          {(Object.keys(status) as Flow[]).map((k) => (
            <span key={k} data-state={k}>
              {status[k]}
            </span>
          ))}
        </div>
      </div>
      <aside
        ref={detail}
        tabIndex={-1}
        className={css.detail}
        aria-live="polite"
        data-state={current.status}
      >
        <header>
          <h2>{current.title}</h2>
          <span>{status[current.status]}</span>
        </header>
        <b>{current.value}</b>
        <p>{current.details}</p>
        {freq && (
          <p>
            {(khz / 1000).toFixed(3)} MHz · {freq.bandwidth} kHz
            <br />
            {t("Sóng mang", "Carrier")}: {(freq.hz / 1e6).toFixed(5)} MHz
          </p>
        )}
        {current.alerts.map((x) => (
          <p
            key={x.id}
            className={css.alert}
            data-state={x.severity === "alarm" ? "alarm" : "standby"}
          >
            {x.module} · {alarmTitle(x, lang)} {x.ack ? "· ACK" : ""}
          </p>
        ))}
        <small>Jotron 1300848 Rev. 21 · PDF {current.page}</small>
        <div
          className={css.rack}
          aria-label={t("Vị trí trong tủ", "Rack location")}
          role="group"
        >
          {(["rx", "tx", "psu"] as const).map((id) => (
            <button
              type="button"
              key={id}
              data-location={id}
              aria-pressed={unit === id}
              onClick={() => {
                filter(-1);
                choose(id);
              }}
            >
              <span>
                {id === "rx"
                  ? "RA-7203"
                  : id === "tx"
                    ? "TA-7650"
                    : String(a.psuModel)}
              </span>
              <i data-on={v[id]} />
            </button>
          ))}
        </div>
        <div className={css.links}>
          {routes
            .filter((id) => !panels || panels.includes(id))
            .map((id) => (
              <button
                type="button"
                key={id}
                onClick={() => {
                  if (unit && ["rack", "rcms", "mdt"].includes(id))
                    open(id, unit);
                  else open(id);
                }}
              >
                {labels[id]}
              </button>
            ))}
        </div>
      </aside>
    </section>
  );
}
