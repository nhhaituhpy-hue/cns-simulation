"use client";

import {
  Activity,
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
import { workstationName, workstations } from "./workstations";
import { AudioMonitor } from "./AudioMonitor";
import { useRadioClock } from "./useRadioClock";
import { OperatorPractice } from "./OperatorPractice";
import { WorkstationPractice } from "./WorkstationPractice";
import { WiringPractice } from "./WiringPractice";
import { SupplyPractice } from "./SupplyPractice";
import { TransmitterPractice } from "./TransmitterPractice";
import { ReceiverPractice } from "./ReceiverPractice";
import { Rack } from "./Rack";
import { Remote, useDesk } from "./Remote";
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
  const [drill, practise] = useState<
    "rx" | "tx" | "psu" | "rear" | "rcms" | "mdt" | "rrc" | "vcs" | null
  >(null);
  const [selected, selectPanel] = useState<Panel>(initialPanel);
  const [focusUnit, focus] = useState<"tx" | "rx" | "psu">();
  const [language, setLanguage] = useState<"vi" | "en" | null>(null);
  const lang = language ?? preferred ?? "vi";
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [state, dispatch] = useReducer(
    transition,
    initialState,
    (s) => s ?? initial(),
  );
  const panels = state.allowedPanels ?? workstations;
  const panel = panels.includes(selected) ? selected : panels[0];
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
  useRadioClock(dispatch, disabled || !!drill, 250);
  const view = snapshot(state);
  const props = { state, view, send, lang };
  const rcms = useDesk(),
    mdt = useDesk();
  function open(next: Panel, unit?: "tx" | "rx" | "psu") {
    if (disabled || !panels.includes(next)) return;
    focus(panel === "diagram" && next === "rack" ? unit : undefined);
    if (unit && (next === "rcms" || next === "mdt")) {
      const desk = next === "mdt" ? mdt : rcms;
      desk.select(unit);
      desk.showTree(false);
    }
    selectPanel(next);
  }
  const c = state.connections,
    a = state.values;
  const last = state.events.at(-1);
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
        {drill === "rx" && (
          <ReceiverPractice lang={lang} exit={() => practise(null)} />
        )}
        {drill === "tx" && (
          <TransmitterPractice lang={lang} exit={() => practise(null)} />
        )}
        {drill === "psu" && (
          <SupplyPractice lang={lang} exit={() => practise(null)} />
        )}
        {drill === "rear" && (
          <WiringPractice lang={lang} exit={() => practise(null)} />
        )}
        {(drill === "mdt" || drill === "rcms") && (
          <WorkstationPractice
            mode={drill}
            lang={lang}
            exit={() => {
              practise(null);
              open("rack");
            }}
          />
        )}
        {(drill === "rrc" || drill === "vcs") && (
          <OperatorPractice
            mode={drill}
            lang={lang}
            exit={() => {
              practise(null);
              open("rack");
            }}
          />
        )}
        {!drill && (
          <nav
            className={css.nav}
            aria-label={t("Thiết bị VHF", "VHF station")}
          >
            {!training && !initialState && !onState && panel === "rack" && (
              <>
                <button
                  className={css.tryRx}
                  type="button"
                  onClick={() => practise("rx")}
                >
                  {t("Thực hành tại máy thu", "Practise on receiver")}
                </button>
                <button
                  className={css.tryTx}
                  type="button"
                  onClick={() => practise("tx")}
                >
                  {t("Thực hành tại máy phát", "Practise on transmitter")}
                </button>
                <button
                  className={css.tryPsu}
                  type="button"
                  onClick={() => practise("psu")}
                >
                  {t("Thực hành tại bộ nguồn", "Practise on power supply")}
                </button>
              </>
            )}
            {!training && !initialState && !onState && panel === "rear" && (
              <button
                type="button"
                className={css.tryRx}
                onClick={() => practise("rear")}
              >
                {t("Thực hành đấu nối", "Practise wiring")}
              </button>
            )}
            {!training &&
              !initialState &&
              !onState &&
              (panel === "mdt" || panel === "rcms") && (
                <button
                  className={css.tryRx}
                  type="button"
                  onClick={() => practise(panel)}
                >
                  {t("Thực hành", "Practise")} {panel.toUpperCase()}
                </button>
              )}
            {!training &&
              !initialState &&
              !onState &&
              (panel === "rrc" || panel === "vcs") && (
                <button
                  className={css.tryRx}
                  type="button"
                  onClick={() => practise(panel)}
                >
                  {t("Thực hành", "Practise")} {panel.toUpperCase()}
                </button>
              )}
            {panels.map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={id === panel}
                onClick={() => open(id)}
              >
                {workstationName(id, lang)}
              </button>
            ))}
          </nav>
        )}
        {!drill &&
          panel !== "rack" &&
          recent &&
          last.command.source !== "front" && (
            <div className={css.error} role="alert">
              {t("Từ chối thao tác", "Command rejected")}: {last.reason}
            </div>
          )}
        <div hidden={!!drill} className={css.stage}>
          {panels.includes("rack") && (
            <Activity mode={!drill && panel === "rack" ? "visible" : "hidden"}>
              <Rack
                key={state.runId}
                {...props}
                focusUnit={focusUnit}
                showTrace={!training && !initialState && !onState}
              />
            </Activity>
          )}
          {drill || panel === "rack" || (disabled && (panel==="rrc"||panel==="vcs")) ? null : panel === "rear" ? (
            <Rear {...props} />
          ) : panel === "diagram" ? (
            <Diagram {...props} panels={panels} open={open} />
          ) : (
            <Remote
              {...props}
              mode={panel}
              desk={panel === "mdt" ? mdt : rcms}
            />
          )}
        </div>
        {!disabled && !drill && panel !== "rrc" && panel !== "vcs" && (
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
        {!training && !state.allowedPanels && !drill && <Trainer {...props} />}
      </fieldset>
    </section>
  );
}
