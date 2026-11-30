"use client";

import { useId } from "react";
import { deriveDmeCabinetLedState } from "@/lib/dme1119a/cabinet-leds";
import { dmeLcuAlarmKeys } from "@/lib/dme1119a/lcu-display";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";
import { useLcuAlarmAudio, useLcuLampTest } from "./dme-1119a-lcu-controls";
import { dmeLcuView, lcuMonitorColumns, lcuTransmitterRows, type DmeLcuLamp } from "./dme-1119a-lcu-view";
import styles from "./dme-1119a-lcu-faceplate.module.css";

function Lamp({ lamp }: { lamp: DmeLcuLamp }) {
  return <span className={styles.lamp} data-led={lamp.id} data-on={String(lamp.color !== "off")} data-color={lamp.color} aria-hidden />;
}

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
    <div className={styles.chassis} role="group" aria-label="Mặt trước Local Control Unit DME 1119A">
      <div className={styles.faceplate}>
        <header className={styles.nameplate}><strong>LOCAL CONTROL UNIT</strong><span>1A1 · DME 1119A</span></header>
        <section className={styles.lcd} aria-label="Màn hình LCU" data-powered={powered}>
          <div className={styles.lcdReadout}>
            <div className={styles.lcdHeading} aria-live="polite" aria-atomic="true">
              <strong id={lcdTitleId}>{screen?.title ?? "Mất nguồn LCU"}</strong>
              {screen && <span>{page % screen.count + 1}/{screen.count}</span>}
            </div>
            {screen && <dl aria-labelledby={lcdTitleId}>
              {screen.rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
          </div>
          <div className={styles.softKeys}>
            <button type="button" disabled={!powered} onClick={() => setPage(page - 1)}>Prev</button>
            <button type="button" disabled={!powered} onClick={() => setPage(0)}>Main</button>
            <button type="button" disabled={!powered} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </section>

        <fieldset className={styles.transmitters}>
          <legend>TRANSMITTER</legend>
          {lcuTransmitterRows.map((row) => {
            const txKey = (tx: 1 | 2) => (
              <button type="button" aria-label={`${row.label} ${tx}`}
                aria-pressed={powered && (tx === 1 || !single) && leds.transmitters[tx][row.key] !== "off"}
                disabled={!canControl || (tx === 2 && single) || (leds.interlockedOff && row.key !== "off") || (row.key === "load" && !hotStandby)}
                onClick={() => command(row.key, tx)}>
                <Lamp lamp={view.txLamp(tx, row)} />{tx}
              </button>
            );
            return <div className={styles.txRow} key={row.key}>{txKey(1)}<span>{row.label}</span>{txKey(2)}</div>;
          })}
          <p className={styles.mode}>{!powered ? "MẤT NGUỒN" : leds.interlockedOff ? "INTERLOCKED OFF" : local ? "LOCAL" : "REMOTE"}</p>
        </fieldset>

        <div className={styles.rightPanels}>
          <fieldset>
            <legend>MONITOR</legend>
            <div className={styles.monitorPaths}>
              {(["integral", "standby"] as const).map((path) => {
                const label = path.toUpperCase();
                const available = path === "integral" || standbyMonitor;
                return (
                  <div className={styles.monitorPath} key={path}>
                    <table aria-label={label}>
                      <caption>{label}</caption>
                      <thead><tr><th scope="col">No.</th><th scope="col">NORMAL</th><th scope="col">PRIMARY</th><th scope="col">SECONDARY</th></tr></thead>
                      <tbody>
                        {([1, 2] as const).map((monitor) => (
                          <tr key={monitor}><th scope="row">{monitor}</th>
                            {lcuMonitorColumns.map((column) => {
                              const lamp = view.monitorLamp(path, monitor, column);
                              return <td key={column.key}><Lamp lamp={lamp} /><span className={styles.screenReaderOnly}>{lamp.color !== "off" ? "Sáng" : "Tắt"}</span></td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button type="button" aria-label={`${label} BYPASS`} aria-pressed={powered && available && leds.bypass[path]}
                      disabled={!canControl || !available}
                      onClick={() => command(`${path}-bypass`)}>
                      <Lamp lamp={view.bypassLamp(path)} />BYPASS
                    </button>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend>SYSTEM</legend>
            <div className={styles.systemPanel}>
              <div className={styles.systemKeys}>
                <button type="button" aria-pressed={powered && local} disabled={!powered} onClick={() => command("local")}>
                  <Lamp lamp={view.localLamp} />LOCAL CONTROL
                </button>
                <button type="button" className={styles.lampTest} aria-pressed={powered && lampTest} disabled={!powered} {...lampTestHandlers}>LAMP TEST</button>
                <button type="button" disabled={!powered} onClick={() => command("silence")}>ALARM SILENCE</button>
                <button type="button" disabled={!powered} onClick={() => command("reset")}>RESET</button>
              </div>
              <ul className={styles.systemLamps}>
                {view.system.map(({ label, lamp }) => (
                  <li key={lamp.id}><Lamp lamp={lamp} />{label}<span className={styles.screenReaderOnly}>: {lamp.color !== "off" ? "Sáng" : "Tắt"}</span></li>
                ))}
              </ul>
            </div>
            <label className={styles.volume}>
              <span>VOLUME</span>
              <input aria-label="VOLUME" type="range" min="0" max="100" disabled={!powered} value={volume}
                onChange={(event) => setVolume(Number(event.currentTarget.value))} />
              <span aria-hidden>{volume}%</span>
            </label>
          </fieldset>
        </div>
        <p className={styles.partNumber}>571118A-0001-032 · FIGURE 3-54</p>
      </div>
    </div>
  );
}
