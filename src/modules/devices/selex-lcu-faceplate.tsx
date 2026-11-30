import type { ComponentProps, ReactNode } from "react";
import styles from "./dvor-1150a/dvor-block-diagram.module.css";

const transmitterRows = [["main", "MAIN SELECT"], ["antenna", "ANTENNA"], ["load", "LOAD"], ["off", "OFF"]] as const;
const monitorPaths = ["integral", "standby"] as const;
const monitorColumns = [["normal", "Normal"], ["primary", "Primary"], ["secondary", "Secondary"]] as const;
const systemIndicators = [
  ["maintenance-alert", "MAINTENANCE ALERT"],
  ["remote-control-fault", "REMOTE CONTROL FAULT"],
  ["battery-fault", "BATTERY FAULT"],
  ["on-battery", "ON BATTERY"],
  ["interlocked-off", "INTERLOCKED OFF"],
  ["lcu-power", "LCU POWER OK"],
] as const;
const numbers = [1, 2] as const;

export type SelexLcuTxAction = typeof transmitterRows[number][0];
type MonitorPath = typeof monitorPaths[number];
type MonitorColumn = typeof monitorColumns[number][0];
type SelexLcuIndicator = typeof systemIndicators[number][0];
type LcuLamp = { lit: boolean } | { id: string; color: "off" | "green" | "red" | "amber"; label?: string };
type LcuKey = Pick<ComponentProps<"button">, "disabled" | "aria-pressed" | "onClick"
  | "onPointerDown" | "onLostPointerCapture" | "onKeyDown" | "onBlur">;
type LitKey = LcuKey & { lamp: LcuLamp };

interface SelexLcuFaceplateProps {
  label?: string;
  lcd: ReactNode;
  lcdPowered?: boolean;
  lcdKeys: Record<"prev" | "main" | "next", LcuKey>;
  transmitterKey: (tx: 1 | 2, action: SelexLcuTxAction) => LitKey;
  monitorLamp: (path: MonitorPath, monitor: 1 | 2, column: MonitorColumn) => LcuLamp;
  bypassKey: (path: MonitorPath) => LitKey & { "aria-label": string };
  systemKeys: { local: LitKey; lampTest: LcuKey; silence: LcuKey; reset: LcuKey };
  systemLamp: (indicator: SelexLcuIndicator) => LcuLamp | undefined;
  volume: { label: string; value: number; disabled?: boolean; valueText?: string; onChange: (value: number) => void };
  alarmStatus?: ReactNode;
}

function Lamp({ position, lamp, label, className }: { position: string; lamp?: LcuLamp; label?: string; className?: string }) {
  const coloredLamp = lamp && "color" in lamp ? lamp : undefined;
  const lit = lamp && "lit" in lamp ? lamp.lit : !!coloredLamp && coloredLamp.color !== "off";
  return <i
    className={className}
    role={coloredLamp && label ? "img" : undefined}
    aria-hidden={!label || undefined}
    aria-label={label && coloredLamp ? `${coloredLamp.label ?? label}: ${lit ? "Sáng" : "Tắt"}` : label}
    data-lcu-lamp={position}
    data-lit={lit}
    data-led={coloredLamp?.id}
    data-on={coloredLamp ? lit : undefined}
    data-color={coloredLamp?.color}
  />;
}

/** The full-size Selex front uses the original DVOR panel geometry and CSS. */
export function SelexLcuFaceplate({
  label, lcd, lcdPowered, lcdKeys, transmitterKey, monitorLamp, bypassKey, systemKeys, systemLamp, volume, alarmStatus,
}: SelexLcuFaceplateProps) {
  const { lamp: localLamp, ...localKey } = systemKeys.local;
  return (
    <div className={styles.lcuPanel} data-faceplate="selex-lcu" role={label ? "group" : undefined} aria-label={label}>
      <div className={styles.lcuDisplay} data-lcu-part="lcd" role="region" aria-label="Màn hình LCU" data-powered={lcdPowered}>
        {lcd}
        <div className={styles.displayControls} data-lcu-part="lcd-keys">
          <button type="button" data-lcu-control="prev" {...lcdKeys.prev}>Prev</button>
          <button type="button" data-lcu-control="main" {...lcdKeys.main}>Main</button>
          <button type="button" data-lcu-control="next" {...lcdKeys.next}>Next</button>
        </div>
      </div>
      <div className={styles.lcuControlPanel} data-lcu-part="controls">
        <fieldset className={styles.transmitterPanel} data-lcu-part="transmitter">
          <legend>TRANSMITTER</legend>
          {transmitterRows.map(([action, legend]) => {
            function txButton(tx: 1 | 2) {
              const { lamp, ...key } = transmitterKey(tx, action);
              const position = `tx${tx}-${action}`;
              return (
                <button type="button" className={styles.lcuSquareButton} data-lcu-control={position} aria-label={`${legend} ${tx}`} {...key}>
                  <Lamp lamp={lamp} position={position} className={action === "off" ? styles.lcuOffIndicator : undefined} />{tx}
                </button>
              );
            }
            return <div key={action} className={styles.transmitterRow}>{txButton(1)}<span>{legend}</span>{txButton(2)}</div>;
          })}
        </fieldset>

        <div className={styles.lcuRightPanels} data-lcu-part="right-panels">
          <fieldset className={styles.monitorPanel} data-lcu-part="monitor">
            <legend>MONITOR</legend>
            {monitorPaths.map((path) => {
              const channel = path.toUpperCase();
              const { lamp, ...key } = bypassKey(path);
              return (
                <div key={path} className={styles.monitorChannel} data-lcu-channel={path}>
                  <strong>{channel}</strong>
                  <div className={styles.monitorHeadings}><span>NORMAL</span><span>ALARM<br /><small>PRIMARY</small></span><span><br /><small>SECONDARY</small></span></div>
                  {numbers.map(monitor => (
                    <div key={monitor} className={styles.monitorRow}>
                      <b>{monitor}</b>
                      {monitorColumns.map(([column, caption]) => (
                        <Lamp key={column} position={`monitor-${path}-${monitor}-${column}`} label={`${channel} ${monitor} ${caption}`}
                          lamp={monitorLamp(path, monitor, column)} className={column === "normal" ? styles.lcuLampNormal : styles.lcuLampAlarm} />
                      ))}
                    </div>
                  ))}
                  <button type="button" className={styles.monitorBypass} data-lcu-control={`bypass-${path}`} {...key}>
                    <Lamp lamp={lamp} position={`bypass-${path}`} />BYPASS
                  </button>
                </div>
              );
            })}
          </fieldset>

          <fieldset className={styles.systemPanel} data-lcu-part="system">
            <legend>SYSTEM</legend>
            <div className={styles.systemButtons}>
              <button type="button" data-lcu-control="local" aria-label="LOCAL CONTROL" {...localKey}><Lamp lamp={localLamp} position="local-control" />LOCAL<br />CONTROL</button>
              <button type="button" data-lcu-control="lamp-test" aria-label="LAMP TEST" {...systemKeys.lampTest}>LAMP<br />TEST</button>
              <button type="button" data-lcu-control="silence" aria-label="ALARM SILENCE" {...systemKeys.silence}>ALARM<br />SILENCE</button>
              <button type="button" data-lcu-control="reset" {...systemKeys.reset}>RESET</button>
            </div>
            <div className={styles.lcuSystemIndicators}>
              {systemIndicators.map(([indicator, legend]) => (
                <span key={indicator}><Lamp position={`system-${indicator}`} label={legend} lamp={systemLamp(indicator)}
                  className={indicator === "lcu-power" ? styles.lcuLampOn : styles.lcuLampAlarm} />{legend}</span>
              ))}
            </div>
            <label className={styles.volumeControl} title={volume.valueText}>
              <input data-lcu-control="volume" aria-label={volume.label} aria-valuetext={volume.valueText} type="range" min="0" max="100"
                disabled={volume.disabled} value={volume.value} onChange={(event) => volume.onChange(Number(event.currentTarget.value))} />
              <span className={styles.volumeKnob} data-lcu-part="volume-knob" aria-hidden />
              <span>VOLUME</span>
            </label>
            {alarmStatus}
          </fieldset>
        </div>
      </div>
    </div>
  );
}
