"use client";

import { useId, type CSSProperties } from "react";
import { deriveDmeCabinetLedState } from "@/lib/dme1119a/cabinet-leds";
import { dmeLcuAlarmKeys } from "@/lib/dme1119a/lcu-display";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";
import { SelexLcuFaceplate } from "../selex-lcu-faceplate";
import { useLcuAlarmAudio, useLcuLampTest } from "./dme-1119a-lcu-controls";
import { dmeLcuView, lcuMonitorColumns, lcuTransmitterRows } from "./dme-1119a-lcu-view";
import styles from "./dme-1119a-lcu-faceplate.module.css";

const transmitterRows = Object.fromEntries(lcuTransmitterRows.map(row => [row.key, row] as const));
const monitorColumns = Object.fromEntries(lcuMonitorColumns.map(column => [column.key, column] as const));

export function Dme1119aLcuFaceplate() {
  const data = useDmePmdtStore((state) => state.data);
  const page = useDmePmdtStore((state) => state.lcuPage);
  const setPage = useDmePmdtStore((state) => state.setLcuPage);
  const monitors = useDmePmdtStore((state) => state.lcuMonitors);
  const lampTest = useDmePmdtStore((state) => state.lcuLampTest);
  const setLampTest = useDmePmdtStore((state) => state.setLcuLampTest);
  const volume = useDmePmdtStore((state) => state.lcuVolume);
  const setVolume = useDmePmdtStore((state) => state.setLcuVolume);
  const silencedKeys = useDmePmdtStore((state) => state.lcuSilencedKeys);
  const command = useDmePmdtStore((state) => state.lcuCommand);
  const leds = deriveDmeCabinetLedState(data).lcu;
  const view = dmeLcuView(data, leds, page, monitors, lampTest);
  const { powered, single, hotStandby, standbyMonitor, screen } = view;
  const local = leds.localControl;
  const canControl = powered && local;
  const hasAudibleAlarm = powered && !local && dmeLcuAlarmKeys(data, monitors).some((key) => !silencedKeys.includes(key));
  const lampTestHandlers = useLcuLampTest(powered, setLampTest);
  useLcuAlarmAudio(powered, hasAudibleAlarm, volume);
  const lcdTitleId = useId();

  return (
    <div className={styles.chassis} style={{ "--dme-lcu-volume-angle": `${-135 + 2.7 * volume}deg` } as CSSProperties}>
      <SelexLcuFaceplate
        label="Mặt trước Local Control Unit DME 1119A"
        lcdPowered={powered}
        lcd={(
          <div className={styles.lcdReadout}>
            <div className={styles.lcdHeading} aria-live="polite" aria-atomic="true">
              <strong id={lcdTitleId}>{screen?.title ?? "Mất nguồn LCU"}</strong>
              {screen && <span>{page % screen.count + 1}/{screen.count}</span>}
            </div>
            {screen && <dl aria-labelledby={lcdTitleId}>
              {screen.rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
          </div>
        )}
        lcdKeys={{
          prev: { disabled: !powered, onClick: () => setPage(page - 1) },
          main: { disabled: !powered, onClick: () => setPage(0) },
          next: { disabled: !powered, onClick: () => setPage(page + 1) },
        }}
        transmitterKey={(tx, action) => ({
          "aria-pressed": powered && (tx === 1 || !single) && leds.transmitters[tx][action] !== "off",
          disabled: !canControl || (tx === 2 && single) || (leds.interlockedOff && action !== "off") || (action === "load" && !hotStandby),
          onClick: () => command(action, tx),
          lamp: view.txLamp(tx, transmitterRows[action]),
        })}
        monitorLamp={(path, monitor, column) => view.monitorLamp(path, monitor, monitorColumns[column])}
        bypassKey={(path) => {
          const available = path === "integral" || standbyMonitor;
          return {
            "aria-label": `${path.toUpperCase()} BYPASS`,
            "aria-pressed": powered && available && leds.bypass[path],
            disabled: !canControl || !available,
            onClick: () => command(`${path}-bypass`),
            lamp: view.bypassLamp(path),
          };
        }}
        systemKeys={{
          local: { "aria-pressed": powered && local, disabled: !powered, onClick: () => command("local"), lamp: view.localLamp },
          lampTest: { "aria-pressed": powered && lampTest, disabled: !powered, ...lampTestHandlers },
          silence: { disabled: !powered, onClick: () => command("silence") },
          reset: { disabled: !powered, onClick: () => command("reset") },
        }}
        systemLamp={(indicator) => {
          const id = indicator === "lcu-power" ? "lcu-system-lcu-power-on" : `lcu-system-${indicator}`;
          const projection = view.system.find(({ lamp }) => lamp.id === id);
          return projection && { ...projection.lamp, label: projection.label };
        }}
        volume={{ label: "VOLUME", value: volume, valueText: `${volume}%`, disabled: !powered, onChange: setVolume }}
      />
    </div>
  );
}
