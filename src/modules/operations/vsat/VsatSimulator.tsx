"use client";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useReducer,
  useState,
} from "react";
import {
  initial,
  snapshot,
  transition,
  params,
  faultIds,
  reasonText,
  type Chain,
  type State,
  type Command,
} from "./engine";
import { indicated } from "./engine-alarms";
import { Rack } from "./Rack";
import { Remote } from "./Remote";
import { Fields } from "./Fields";
import { Geo, geoStatus } from "./Geo";
import { Signal } from "./Signal";
import { objects } from "./objects";
import type { Panel, PanelProps } from "./panel";
import s from "./station.module.css";
export type VsatSimulatorProps = {
  initialState?: State;
  onState?: (state: State) => void;
  lang?: "vi" | "en";
  training?: boolean;
  disabled?: boolean;
  initialPanel?: Panel;
};
const faultText: Record<string, [string, string]> = {
  remote: ["Mất trạm xa", "Remote loss"],
  rx1: ["Mất RX1", "RX1 loss"],
  rx2: ["Mất RX2", "RX2 loss"],
  telnet: ["Mất Telnet", "Telnet loss"],
  snmp: ["Mất SNMP", "SNMP loss"],
  web: ["Mất Web", "Web loss"],
  mpCard: ["Lỗi card MP", "MP card fault"],
  e1Sync: ["Mất đồng bộ E1", "E1 sync loss"],
  bucHot: ["BUC quá nhiệt", "BUC overheat"],
  bucCurrent: ["Quá dòng BUC", "BUC overcurrent"],
  lnbDrift: ["Trôi LO của LNB", "LNB drift"],
  ifSwap: ["Đảo TX/RX", "Swapped IF"],
  ifShort: ["Ngắn mạch IF", "IF short"],
  ifLoss: ["Suy hao IF", "IF loss"],
  hub: ["Mất hub", "Hub outage"],
  tdm: ["Mất TDM", "TDM loss"],
  tdma: ["Mất TDMA", "TDMA loss"],
  failover: ["Lỗi chuyển dự phòng", "Switch failure"],
  ac: ["Mất AC", "AC failure"],
  dc: ["Mất DC", "DC failure"],
  ups: ["Lỗi UPS", "UPS fault"],
};
function faultName(key: string, en: boolean) {
  return (
    faultText[key]?.[en ? 1 : 0] ??
    key
      .replace(/Main$/, en ? " main fault" : " lỗi máy chính")
      .replace(/Standby$/, en ? " standby fault" : " lỗi dự phòng")
  );
}
function Conditions(p: PanelProps) {
  const en = p.lang === "en";
  return (
    <details className={s.conditions}>
      <summary>{en ? "Simulation settings" : "Điều kiện mô phỏng"}</summary>
      <div className={s.faults}>
        {faultIds.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={!!p.state.faults[key]}
            onClick={() =>
              p.send({
                type: "fault",
                source: "trainer",
                key,
                value: !p.state.faults[key],
              })
            }
          >
            {faultName(key, en)}
          </button>
        ))}
      </div>
      <Fields
        {...p}
        source="trainer"
        keys={params.filter((x) => x.trainer).map((x) => x.key)}
      />
    </details>
  );
}
function Metrics(p: PanelProps & { full?: boolean }) {
  const v = p.view,
    en = p.lang === "en";
  const data: [keyof typeof v, string, string][] = [
    ["ebNo", "Eb/No", "dB"],
    ["cn", "C/N", "dB"],
    ["margin", en ? "Margin" : "Dự trữ", "dB"],
    ["throughput", en ? "Traffic" : "Lưu lượng", "kb/s"],
    ["loss", en ? "Loss" : "Mất gói", "%"],
    ["esNo", "Es/No", "dB"],
    ["rxLevel", "RX", "dBm"],
    ["txPower", "TX", "dBm"],
    ["temperature", "BUC", "°C"],
    ["current", "BUC", "A"],
    ["latency", en ? "Delay" : "Trễ", "ms"],
    ["queue", en ? "Queue" : "Hàng đợi", ""],
    ["boost", p.state.chain === "scpc" ? "AUPC" : "TLC", "dB"],
    ["pointingLoss", en ? "Pointing loss" : "Lệch hướng", "dB"],
    ["rainLoss", en ? "Rain" : "Mưa", "dB"],
    ["capacity", en ? "Capacity" : "Dung lượng", "kb/s"],
  ];
  if (p.state.chain === "tdma")
    data.push(
      ["slot", en ? "Time slot" : "Khe thời gian", ""],
      ["burst", "Burst", ""],
    );
  return (
    <div className={s.metrics}>
      {data.slice(0, p.full ? data.length : 5).map(([key, label, unit]) => (
        <button
          key={key + unit}
          type="button"
          onClick={() => {
            p.send({
              type: "inspect",
              key,
              source: "diagram",
            });
            if (!p.full) p.open("link");
          }}
        >
          <span>{label}</span>
          <b>
            {typeof v[key] === "number"
              ? Number(v[key].toFixed(2))
              : v[key]
                ? "ON"
                : "OFF"}{" "}
            <small>{unit}</small>
          </b>
        </button>
      ))}
    </div>
  );
}
function LinkPanel(p: PanelProps) {
  const { state, lang, view } = p;
  const en = lang === "en";
  const units =
    state.chain === "scpc"
      ? ["antenna", "lnb", "buc", "mp", "cdm"]
      : ["antenna", "lnb", "buc", "cel"];
  return (
    <section className={s.link}>
      <Metrics {...p} full />
      <div className={s.paths}>
        {["TX", "RX", "LOCK", "SYNC", en ? "Service" : "Dịch vụ"].map(
          (x, i) => (
            <strong
              key={x}
              data-on={
                [view.tx, view.rx, view.lock, view.sync, view.service][i]
              }
            >
              {x}
            </strong>
          ),
        )}
      </div>
      {units.map((id) => (
        <details open key={id}>
          <summary>
            {objects(state.chain)
              .find((o) => o.id === id)
              ?.label(lang)}
          </summary>
          <Fields
            {...p}
            keys={params
              .filter((x) => x.unit === id && !x.trainer)
              .map((x) => x.key)}
            source="diagram"
          />
        </details>
      ))}
    </section>
  );
}
function content(panel: Panel, p: PanelProps, training: boolean) {
  switch (panel) {
    case "network":
      return <Geo {...p} training={training} />;
    case "diagram":
      return <Signal key={p.state.chain} {...p} />;
    case "rack":
    case "rear":
    case "mp":
    case "cdm":
      return <Rack key={panel} {...p} mode={panel} />;
    case "cel":
    case "buc":
    case "modem":
    case "nms":
      return <Remote key={panel} {...p} mode={panel} />;
    case "link":
      return <LinkPanel {...p} />;
  }
}
// Check the replay limit at compile time without loading scenario definitions in the simulator.
const trainingEventLimit: typeof import("./scenario").evidenceLimit = 1200;
export function VsatSimulator({
  initialState,
  onState,
  lang: preferred,
  training = false,
  disabled = false,
  initialPanel = "network",
}: VsatSimulatorProps = {}) {
  const [panel, setPanel] = useState<Panel>(initialPanel),
    [language, languageSet] = useState<"vi" | "en" | null>(null),
    [selected, setSelected] = useState("antenna");
  const [state, dispatch] = useReducer(
    (current: State, cmd: Command | { type: "chain"; chain: Chain }) => {
      if (cmd.type === "chain") return initial({ chain: cmd.chain });
      // Check each queued command against the preceding result, not the last render.
      if (
        training &&
        cmd.type !== "tick" &&
        current.events.length >= trainingEventLimit
      )
        return current;
      return transition(current, cmd);
    },
    initialState,
    (x) => x ?? initial(),
  );
  const view = snapshot(state),
    lang = language ?? preferred ?? "vi",
    en = lang === "en";
  const alarmCount = view.alarms.filter(indicated).length;
  const emit = useEffectEvent((next: State) => onState?.(next));
  useEffect(() => {
    if (!disabled) emit(state);
  }, [state, disabled]);
  useEffect(() => {
    if (disabled) return;
    let then = performance.now();
    const timer = setInterval(() => {
      const ms = Math.floor(performance.now() - then);
      if (ms > 0) {
        dispatch({ type: "tick", source: "system", ms });
        then += ms;
      }
    }, 200);
    return () => clearInterval(timer);
  }, [disabled]);
  const send = useCallback(
    (c: Command) => {
      if (!disabled && !(training && c.source === "trainer")) dispatch(c);
    },
    [training, disabled],
  );
  function open(next: Panel, id?: string) {
    if (id) setSelected(id);
    setPanel(next);
  }
  const p = {
    lang,
    state,
    view,
    send,
    disabled,
    remainingEvents: training ? trainingEventLimit - state.events.length : undefined,
    selected: objects(state.chain).some((o) => o.id === selected)
      ? selected
      : "antenna",
    select: setSelected,
    open,
  };
  const tabs: [Panel, string][] = [
    ["network", "GEO"],
    ["diagram", en ? "Block diagram" : "Sơ đồ khối"],
    ["rack", en ? "Rack" : "Tủ máy"],
    ["rear", en ? "Rear panel" : "Mặt sau"],
    ...(state.chain === "scpc"
      ? ([
          ["mp", "MP4100"],
          ["cdm", "CDM-570AL"],
          ["modem", "CDM Web"],
        ] as [Panel, string][])
      : ([["cel", "CEL / UHP"]] as [Panel, string][])),
    ["buc", "BUC Web"],
    ["nms", "RADview / E-NMS"],
    ["link", en ? "Link" : "Đường truyền"],
  ];
  const last = state.events.at(-1);
  return (
    <section aria-label="VSAT TST" className={s.station}>
      <div className={s.bar}>
        <h1>
          VSAT <b>TST</b>
        </h1>
        {(["scpc", "tdma"] as const)
          .filter((c) => !training || state.chain === c)
          .map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={state.chain === c}
              disabled={disabled}
              onClick={() => {
                if (!training && c !== state.chain) {
                  setSelected("antenna");
                  dispatch({ type: "chain", chain: c });
                  if (
                    !["network", "diagram", "link", "rack", "rear"].includes(
                      panel,
                    )
                  )
                    setPanel("network");
                }
              }}
            >
              {c === "scpc" ? "SCPC" : "TDM/TDMA"}
            </button>
          ))}
        {panel !== "network" && (
          <span className={s.status} data-on={geoStatus(view) === "LOCK"}>
            {geoStatus(view)}
          </span>
        )}
        <button
          type="button"
          className={alarmCount ? s.warn : undefined}
          onClick={() => open("nms")}
        >
          {alarmCount} {en ? "alarms" : "cảnh báo"}
        </button>
        <button type="button" onClick={() => languageSet(en ? "vi" : "en")}>
          {en ? "VI" : "EN"}
        </button>
      </div>
      <nav className={s.tabs} aria-label={en ? "Station" : "Trạm"}>
        {tabs.map(([key, label]) => (
          <button
            type="button"
            key={key}
            aria-pressed={panel === key}
            onClick={() => open(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {state.values.maintenance &&
        !state.values.mute &&
        (state.chain === "scpc"
          ? state.values.carrier
          : state.values.modulator) && (
          <div role="alert" className={s.warn}>
            {en
              ? "RF maintenance · Mute transmit before touching the feed."
              : "Bảo dưỡng RF · Khóa phát trước khi thao tác tại cụm tiếp sóng."}
          </div>
        )}
      <fieldset className={s.body} disabled={disabled}>
        {panel !== "network" && panel !== "link" && <Metrics {...p} />}
        {last && !last.accepted && (
          <div role="alert" className={s.warn}>
            {en ? "Rejected" : "Từ chối"} · {last.command.key} ·{" "}
            {reasonText(last.reason, lang)}
          </div>
        )}
        {content(panel, p, training)}
        {!training && <Conditions {...p} />}
      </fieldset>
    </section>
  );
}
