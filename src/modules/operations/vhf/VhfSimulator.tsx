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
  type State,
  type Command,
  type Param,
  type Value,
} from "./engine";
import { AudioMonitor } from "./AudioMonitor";
import { Rack } from "./Rack";
import { Remote } from "./Remote";
import { Diagram, Rear, type Panel } from "./Wiring";
import type { PanelProps } from "./panel";
import css from "./station.module.css";

export type VhfSimulatorProps = {
  initialState?: State;
  initialPanel?: Panel;
  onState?: (state: State) => void;
  lang?: "vi" | "en";
  training?: boolean;
  disabled?: boolean;
};

const faultNames: Record<string, [string, string]> = {
  pa: ["Khuếch đại công suất TX", "TX power amplifier"],
  modulator: ["Điều chế TX", "TX modulator"],
  rxPower: ["Nguồn máy thu", "RX power"],
  rxRf: ["Cao tần RX", "RX RF frontend"],
  psu: ["Nguồn máy phát", "TX power supply"],
  sip: ["Mất SIP", "SIP failure"],
  rcms: ["Mất RCMS", "RCMS failure"],
  stuck: ["Kẹt PTT", "Stuck PTT"],
  phase: ["Lệch pha RF", "RF phase error"],
  keepalive: ["Mất bản tin duy trì", "Keepalive lost"],
  rxLo: ["Mất khóa LO thu", "RX LO unlock"],
  txLo: ["Mất khóa LO phát", "TX LO unlock"],
  lowInput: ["Ép công suất thấp", "Force low power"],
  standbyTx: ["Ép TX dự phòng", "External TX standby"],
  standbyRx: ["Ép RX dự phòng", "External RX standby"],
  highSwr: ["SWR cao", "High SWR"],
  externalTx: ["Báo động ngoài TX", "TX external alarm"],
  externalRx: ["Báo động ngoài RX", "RX external alarm"],
};
const labels: Record<string, string> = {
  txOn: "Nguồn TX",
  rxOn: "Nguồn RX",
  simultaneousCalls: "Gọi đồng thời",
  sharedAntenna: "Dùng chung anten",
  sessionDemand: "Số phiên SIP yêu cầu",
  sipAuth: "VCS đã xác thực",
  delayMs: "Độ trễ mạng",
  jitterMs: "Biến thiên độ trễ",
  sqHysteresis: "Độ trễ ngưỡng SQ",
  acVoltage: "Điện áp AC",
  rxTemperature: "Nhiệt độ RX",
  psuTemperature: "Nhiệt độ PSU",
  txCurrent: "Dòng TX",
  rxCurrent: "Dòng RX",
  lnaCurrent: "Dòng LNA",
  ifCurrent: "Dòng IF",
  rxLoLevel: "Mức LO thu",
  txLoLevel: "Mức LO phát",
  rssi: "Mức thu",
  sn: "Tỷ số S/N",
  swr: "SWR",
  dcVoltage: "Điện áp DC",
  temperature: "Nhiệt độ",
  backupEnabled: "Dự phòng",
  psuModel: "Bộ nguồn",
  current: "Dòng điện",
  voltage: "Điện áp",
  delay: "Độ trễ",
};

function ExerciseControl({
  param,
  value,
  apply,
  lang,
}: {
  param: Param;
  value: Value;
  apply: (v: Value) => void;
  lang: "vi" | "en";
}) {
  const options =
    param.options ?? (typeof value === "boolean" ? [true, false] : undefined);
  return (
    <label>
      {lang === "vi" ? (labels[param.key] ?? param.label) : param.label}{" "}
      {param.suffix}
      {options ? (
        <select
          value={String(value)}
          onChange={(e) => apply(options[e.target.selectedIndex])}
        >
          {options.map((option) => (
            <option key={String(option)} value={String(option)}>
              {typeof option === "boolean" ? (option ? "ON" : "OFF") : option}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={typeof value === "number" ? "number" : "text"}
          min={param.min}
          max={param.max}
          step={param.step}
          defaultValue={String(value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            const next =
              typeof value === "number" ? field.valueAsNumber : field.value;
            if (next !== value && field.value && field.checkValidity())
              apply(next);
            field.value = String(value);
          }}
        />
      )}
    </label>
  );
}

function Trainer({ state, send, lang }: PanelProps) {
  const vi = lang === "vi";
  return (
    <details className={css.trainer}>
      <summary>{vi ? "Điều kiện mô phỏng" : "Simulation settings"}</summary>
      <div>
        {params
          .filter((p) => p.unit === "system")
          .map((p) => (
            <ExerciseControl
              key={`${p.key}:${state.values[p.key]}`}
              param={p}
              value={state.values[p.key]}
              lang={lang}
              apply={(value) =>
                send({ type: "set", key: p.key, value, source: "trainer" })
              }
            />
          ))}
      </div>
      <div>
        {faultIds.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={!!state.faults[key]}
            onClick={() =>
              send({
                type: "fault",
                source: "trainer",
                key,
                value: !state.faults[key],
              })
            }
          >
            {faultNames[key]?.[vi ? 0 : 1] ?? key}
            {state.faults[key] ? " · ON" : ""}
          </button>
        ))}
      </div>
    </details>
  );
}

export function VhfSimulator({
  initialState,
  initialPanel = "rack",
  onState,
  lang: preferred,
  training = false,
  disabled = false,
}: VhfSimulatorProps = {}) {
  const [panel, open] = useState<Panel>(initialPanel);
  const [language, setLanguage] = useState<"vi" | "en" | null>(null);
  const lang = language ?? preferred ?? "vi";
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [state, dispatch] = useReducer(
    transition,
    initialState,
    (s) => s ?? initial(),
  );
  const send = useCallback(
    (cmd: Command) => {
      if (!disabled && !(training && cmd.source === "trainer")) dispatch(cmd);
    },
    [disabled, training],
  );
  const emit = useEffectEvent((s: State) => onState?.(s));
  useEffect(() => {
    if (!disabled) emit(state);
  }, [state, disabled]);
  useEffect(() => {
    if (disabled) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const ms = Math.floor(now - previous);
      if (ms > 0) {
        previous += ms;
        dispatch({ type: "tick", source: "system", ms });
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [disabled]);
  const view = snapshot(state);
  const props = { state, view, send, lang };
  const c = state.connections,
    a = state.values;
  const last = state.events.at(-1);
  const tabs: [Panel, string][] = [
    ["rack", t("Mặt trước", "Front panel")],
    ["rear", t("Mặt sau", "Rear panel")],
    ["diagram", t("Sơ đồ khối", "Block diagram")],
    ["rcms", "RCMS / MDT"],
    ["rrc", "RRC / VCS"],
  ];
  const recent = last && !last.accepted && state.now - last.at < 4500;
  return (
    <section className={css.station} aria-label="Jotron TR7750" lang={lang}>
      <header className={css.heading}>
        <span className={css.brand}>JOTRON</span>
        <h1>TR7750 · TST</h1>
        <small>Mô phỏng / Simulation</small>
        {!preferred && (
          <button
            type="button"
            onClick={() => setLanguage(lang === "vi" ? "en" : "vi")}
          >
            {t("EN", "VI")}
          </button>
        )}
      </header>
      <fieldset disabled={disabled} inert={disabled}>
        <nav className={css.nav} aria-label={t("Thiết bị VHF", "VHF station")}>
          {tabs.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === panel}
              onClick={() => open(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className={css.strip}>
          <b data-active={view.rx}>RX {view.rx ? view.rxSource : "OFF"}</b>
          <b data-active={view.tx}>TX {view.tx ? view.txSource : "OFF"}</b>
          <span data-active={view.keyed}>OUT {view.watts.toFixed(1)} W</span>
          <span data-active={view.sq}>SQ {view.sq ? "OPEN" : "CLOSED"}</span>
          <span data-active={view.sip === "connected"}>
            SIP {view.sip.toUpperCase()}
          </span>
          <span data-warn={view.alarms.length > 0}>
            BITE {view.alarms.length}
          </span>
        </div>
        {recent && (
          <div className={css.error} role="alert">
            {t("Từ chối thao tác", "Command rejected")}: {last.reason}
          </div>
        )}
        <div className={css.stage}>
          {panel === "rack" ? (
            <Rack {...props} />
          ) : panel === "rear" ? (
            <Rear {...props} />
          ) : panel === "diagram" ? (
            <Diagram {...props} open={open} />
          ) : (
            <Remote {...props} mode={panel} />
          )}
        </div>
        {!disabled && (
          <AudioMonitor
            lang={lang}
            input={{
              audio: view.audio,
              signal: view.signal,
              sidetone: view.sidetone,
              volumes: [
                Number(a.speakerVolume),
                Number(a.rxVolume),
                Number(a.lineVolume),
                Number(a.voipVolume),
              ].map((level) => level * view.audioGain),
              routes: [view.speaker, view.headset, view.line, view.voip],
              side:
                (Number(a.sidetoneLevel) *
                  Number(
                    view.audioInput === "VoIP" ? a.voipVolume : a.txVolume,
                  )) /
                100,
              tone: view.audioInput === "Modgen" ? Number(a.modgenHz) : 850,
              mic: c.mic && view.audioInput === "Mic",
            }}
          />
        )}
        {!training && <Trainer {...props} />}
      </fieldset>
    </section>
  );
}
