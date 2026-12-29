"use client";
import { useRef, useState } from "react";
import { params, type Unit } from "./engine";
import { winner } from "./engine-view";
import { RrcPtt } from "./RrcPtt";
import { fieldLock, Channels, Setting } from "./RemoteEditor";
import { clock, mhz, words, channel } from "./RemoteReadouts";
import { alarmTitle } from "./RemoteLog";
import { AudioMonitor } from "./AudioMonitor";
import type { PanelProps } from "./panel";
import s from "./OperatorPanel.module.css";

type Props = PanelProps & {
  mode: "rrc" | "vcs";
  tx?: string;
  rx?: string;
  sip: string;
  txMode: string;
  rxMode: string;
};
function Gear() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M9 3V1h6v2l3 2 2-1 3 5-2 1v4l2 1-3 5-2-1-3 2v2H9v-2l-3-2-2 1-3-5 2-1v-4L1 9l3-5 2 1z" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  );
}
function Speaker({ muted }: { muted: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d="M2 9h4l6-5v16l-6-5H2Z" />
      {muted ? (
        <path d="m16 9 6 6m0-6-6 6" />
      ) : (
        <path d="M15 8q4 4 0 8m3-11q7 7 0 14" />
      )}
    </svg>
  );
}
export function OperatorPanel({
  state,
  view,
  lang,
  send: dispatch,
  mode,
  tx,
  rx,
  sip,
  txMode,
  rxMode,
}: Props) {
  const send: PanelProps["send"] = (command) =>
    dispatch(state.allowedPanels ? { ...command, operatorPanel: mode } : command);
  const t = words(lang),
    v = state.values,
    vcs = mode === "vcs";
  const [page, open] = useState<"home" | "tune" | "system">("home");
  const [armed, arm] = useState(false),
    [listen, hear] = useState(true),
    [muted, mute] = useState(false);
  const [target, select] = useState<Unit | undefined>();
  const [volume, adjust] = useState(50),
    [returnVolume, adjustSide] = useState(50);
  const lock = target === "tx" ? tx : target === "rx" ? rx : tx || rx;
  const held = state.held.rrc !== undefined;
  const canTx =
    !tx &&
    !view.txStandby &&
    !state.faults.pa &&
    !state.faults.txLo &&
    !state.faults.phase &&
    !state.faults.modulator;
  if (armed && !canTx) arm(false);
  const ptt = (
    <RrcPtt
      disabled={!armed || !canTx || page !== "home"}
      active={held}
      lang={lang}
      send={send}
      engineFrame={state}
    />
  );
  const air = held && view.keyed && winner(state) === "rrc",
    side = air && view.audioInput === "VoIP" && view.sidetone;
  const listening = listen && !muted && volume > 0 && !rx && view.voip;
  const problem = view.alarms.some((a) => a.severity === "alarm");
  const start = (unit: Unit) =>
    state.channels[unit].indexOf(Number(v[unit + "Frequency"])) + 1;
  const shown = (unit: Unit) => (start(unit) ? channel(start(unit)) : "VFO");
  const setting = (key: string) => params.find((p) => p.key === key)!;
  const locked = (unit: Unit, key: string) =>
    fieldLock(
      {
        unit,
        lang,
        values: v,
        allowed: state.allowed,
        lock: unit === "tx" ? tx : rx,
      },
      setting(key),
    );
  const toggle = (unit: Unit, key: string) =>
    send({ type: "set", source: "rrc", key, unit, value: !v[key] });
  const sq = (
    <button
      type="button"
      aria-pressed={!!v.squelch}
      disabled={held || !!locked("rx", "squelch")}
      onClick={() => toggle("rx", "squelch")}
    >
      {t("Squelch", "Khóa nhiễu")} · {v.squelch ? "ON" : "OFF"}
    </button>
  );
  const options = (
    <div className={s.options}>
      <div className={s.row}>
        {(["rx", "tx", undefined] as const).map((unit) => (
          <button
            type="button"
            key={unit ?? "trx"}
            aria-pressed={target === unit}
            onClick={() => select(unit)}
          >
            {unit === "rx"
              ? t("Rx only", "Chỉ Rx")
              : unit === "tx"
                ? t("Tx only", "Chỉ Tx")
                : "TRx"}
          </button>
        ))}
        <button type="button" onClick={() => open("home")}>
          {t("Close", "Đóng")}
        </button>
      </div>
      {!lock && (
        <Channels
          key={`${target}:${start(target ?? "tx")}`}
          unit={target}
          start={start(target ?? "tx") || 1}
          channels={state.channels}
          disabled={
            !!lock || (!!state.allowed && !state.allowed.includes("recall"))
          }
          source="rrc"
          lang={lang}
          send={send}
        />
      )}
      {target && !(target === "tx" ? tx : rx) && (
        <Setting
          key={target + ":" + v[target + "Frequency"]}
          param={setting(target + "Frequency")}
          send={send}
          source="rrc"
          lang={lang}
          value={v[target + "Frequency"]}
          stored={state.stored[target + "Frequency"]}
          lock={locked(target, target + "Frequency")}
        />
      )}
      <div className={s.row}>
        {(["tx", "rx"] as const).map((u) => (
          <button
            type="button"
            key={u}
            disabled={!!locked(u, u + "Standby")}
            aria-pressed={!!v[u + "Standby"]}
            onClick={() => toggle(u, u + "Standby")}
          >
            {u.toUpperCase()} · {t("Standby", "Chờ")}
          </button>
        ))}
      </div>
      {(!tx || !rx) && (
        <div className={s.levels}>
          {(["voipVolume", "sidetoneLevel"] as const).map((key) => {
            const unit = key === "voipVolume" ? "rx" : "tx";
            if (unit === "rx" ? rx : tx) return null;
            return (
              <Setting
                key={key + ":" + v[key]}
                param={setting(key)}
                send={send}
                source="rrc"
                lang={lang}
                value={v[key]}
                stored={state.stored[key]}
                lock={locked(unit, key)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
  const system = (
    <div className={s.system}>
      <div className={s.row}>
        <strong>ED-137C</strong>
        <button type="button" onClick={() => open("home")}>
          {t("Close", "Đóng")}
        </button>
      </div>
      <dl>
        {[
          ["SIP", `${sip} · ${view.sessions}/${view.maxSessions}`],
          [
            "RTP / SCT",
            `${view.rtp ? "ON" : "OFF"} / ${view.sct ? "ON" : "OFF"}`,
          ],
          ["LAN1", view.lan1 ? "UP" : "DOWN"],
          ["LAN2", view.lan2 ? "UP" : "DOWN"],
          [
            "RX · SQ",
            rx
              ? "—"
              : `${view.sq ? "OPEN" : "CLOSED"} · ${view.measuredRssi} dBµV`,
          ],
          [
            "RX · VoIP",
            rx ? "—" : `${view.voip ? "ON" : "OFF"} · ${v.voipVolume}%`,
          ],
          ["TX · OUT", tx ? "—" : `${view.watts} W${view.low ? " · LOW" : ""}`],
          [
            t("Sidetone", "Tiếng hồi"),
            tx ? "—" : `${side ? "ON" : "OFF"} · ${v.sidetoneLevel}%`,
          ],
          [
            t("Delay / jitter", "Trễ / jitter"),
            `${v.delayMs} / ${v.jitterMs} ms`,
          ],
          [t("Recorder", "Luồng ghi"), view.recorder ? "ON" : "OFF"],
          [t("Audio input", "Âm thanh vào"), view.audioInput],
          [t("TX timeout", "Giới hạn phát"), `${v.txTimeout} s`],
        ].map(([a, b]) => (
          <div key={a}>
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
      {view.alarms.map((a) => (
        <div key={a.id}>
          {a.unit.toUpperCase()} · {alarmTitle(a, lang)}
        </div>
      ))}
    </div>
  );
  const flags = (
    <div className={s.flags} aria-live="polite">
      <span data-on={listening}>Rx</span>
      <span data-on={!rx && view.sq}>SQ</span>
      <span data-on={air}>OUT</span>
      <span data-on={side}>{t("Sidetone", "Tiếng hồi")}</span>
      {view.backup && <b>BACKUP</b>}
      {view.low && <b>LOW</b>}
      {problem && <b className={s.warning}>AL</b>}
      {air && <b>{view.watts} W</b>}
    </div>
  );
  const info = (
    <div className={s.info}>
      {state.expired.rrc ? (
        <strong role="alert">
          {t("TX timeout · release PTT", "Hết thời gian phát · nhả PTT")}
        </strong>
      ) : (
        <>
          {tx && <span>Tx · {tx}</span>}
          {rx && <span>Rx · {rx}</span>}
          {!tx && !rx && (
            <span>
              {txMode} / {rxMode} · {shown("tx")}{" "}
              {shown("rx") !== shown("tx") && `/ ${shown("rx")}`}
            </span>
          )}
        </>
      )}
      <span>
        LAN1 {view.lan1 ? "●" : "○"}　LAN2 {view.lan2 ? "●" : "○"}　
        {view.rtp ? "RTP" : "—"}
      </span>
    </div>
  );
  const freq = (
    <div className={s.freq}>
      {!tx && !rx && v.txFrequency === v.rxFrequency ? (
        mhz(v.txFrequency)
      ) : (
        <>
          Rx {rx ? "—" : mhz(v.rxFrequency)} · Tx{" "}
          {tx ? "—" : mhz(v.txFrequency)}
        </>
      )}{" "}
      <small>MHz · TST</small>
    </div>
  );
  const muteKey = (
    <button
      type="button"
      aria-label={t("Mute speaker", "Tắt loa")}
      aria-pressed={muted}
      onClick={() => mute(!muted)}
    >
      <Speaker muted={muted} />
    </button>
  );
  const details = (
    <button
      type="button"
      disabled={held}
      aria-label={t("Voice connection details", "Chi tiết kết nối thoại")}
      aria-pressed={page === "system"}
      onClick={() => open(page === "system" ? "home" : "system")}
    >
      {vcs ? "System" : "•••"}
    </button>
  );
  const home = (
    <div className={s.radio}>
      {freq}
      <div className={s.tiles}>
        <button
          type="button"
          aria-pressed={listen}
          disabled={!!rx}
          onClick={() => hear(!listen)}
        >
          Rx
        </button>
        <button
          type="button"
          aria-pressed={armed}
          disabled={!canTx}
          onClick={() => arm(!armed)}
        >
          Tx
        </button>
        <button
          type="button"
          disabled={held}
          aria-label={t("Radio options", "Tùy chọn vô tuyến")}
          onClick={() => open("tune")}
        >
          <Gear />
        </button>
      </div>
      {sq}
      {flags}
    </div>
  );
  const service = (
    <div className={s.vRadio}>
      <div className={s.keyBank}>
        {freq}
        <div className={s.tileRow}>
          <button
            type="button"
            aria-label="TST · Rx"
            aria-pressed={listen}
            disabled={!!rx}
            onClick={() => hear(!listen)}
          >
            ↓ Rx
          </button>
          <button
            type="button"
            aria-label="TST · Tx"
            aria-pressed={armed}
            disabled={!canTx}
            onClick={() => arm(!armed)}
          >
            ↑ Tx
          </button>
        </div>
      </div>
      {sq}
      {flags}
    </div>
  );
  const stage =
    page === "tune"
      ? options
      : page === "system"
        ? system
        : vcs
          ? service
          : home;
  const grip = useRef<{
    pointer: number;
    dial: number;
    x: number;
    value: number;
  } | null>(null);
  function knob(idx: number, level: number, set: (n: number) => void) {
    const label =
      idx === 1
        ? t("Speaker level", "Mức loa")
        : t("Sidetone level", "Mức tiếng hồi");
    function end(id: number) {
      if (grip.current?.pointer === id) grip.current = null;
    }
    return (
      <label className={s.knob} title={label}>
        <b>
          {idx} · {idx === 1 ? "RX" : "SIDE"}
        </b>
        <span style={{ transform: `rotate(${level * 2.7 - 135}deg)` }} />
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          aria-label={label}
          value={level}
          onPointerDown={(e) => {
            e.preventDefault();
            if (e.button !== 0 || grip.current) return;
            e.currentTarget.focus({ preventScroll: true });
            e.currentTarget.setPointerCapture?.(e.pointerId);
            grip.current = {
              pointer: e.pointerId,
              dial: idx,
              x: e.clientX,
              value: level,
            };
          }}
          onPointerMove={(e) => {
            const g = grip.current;
            if (!g || g.pointer !== e.pointerId || idx !== g.dial) return;
            const steps = Math.trunc((e.clientX - g.x) / 6);
            if (!steps) return;
            g.value = Math.max(0, Math.min(100, g.value + steps * 5));
            g.x =
              g.value === 0 || g.value === 100 ? e.clientX : g.x + steps * 6;
            set(g.value);
          }}
          onPointerUp={(e) => end(e.pointerId)}
          onPointerCancel={(e) => end(e.pointerId)}
          onLostPointerCapture={(e) => end(e.pointerId)}
          onBlur={() => {
            grip.current = null;
          }}
          onChange={(e) => {
            if (!grip.current) set(Number(e.target.value));
          }}
        />
        <output>{level}%</output>
      </label>
    );
  }
  const badge = problem ? "AL" : !view.rtp ? "OFF" : "OK";
  return (
    <section
      className={s.station}
      aria-label={vcs ? "VCS · Panel7" : "RRC · JDU"}
      onKeyDown={(e) => {
        if (e.key === "Escape") open("home");
      }}
    >
      {vcs ? (
        <div className={s.panel7}>
          <div className={s.glass}>
            <header>
              <b>User</b>
              <span>{sip} · ED-137C</span>
              <time>{clock(state.now)}</time>
            </header>
            <div className={s.vbody}>
              {stage}
              {info}
            </div>
            <footer>
              <b data-error={problem}>{badge}</b>
              {details}
              <button
                type="button"
                aria-pressed={page === "tune"}
                disabled={held}
                onClick={() => open("tune")}
              >
                Settings
              </button>
              <button type="button" onClick={() => open("home")}>
                Home
              </button>
              {muteKey}
            </footer>
          </div>
          <div className={s.hardware}>
            <div className={s.socket} aria-hidden="true" />
            <div className={s.grille} aria-hidden="true" />
            <div className={s.knobs}>
              {knob(1, volume, adjust)}
              {knob(2, returnVolume, adjustSide)}
            </div>
            {ptt}
          </div>
          <b className={s.logo}>JOTRON</b>
        </div>
      ) : (
        <div className={s.housing}>
          <div className={s.bezel}>
            <div className={s.screen}>
              <header>
                <b>VHF</b>
                <span>ED-137C</span>
              </header>
              <div className={s.area}>
                {stage}
                {info}
              </div>
              <footer>
                <button
                  type="button"
                  aria-label={t("Volume up", "Tăng âm lượng")}
                  disabled={volume === 100}
                  onClick={() => adjust(Math.min(100, volume + 5))}
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label={t("Volume down", "Giảm âm lượng")}
                  disabled={!volume}
                  onClick={() => adjust(Math.max(0, volume - 5))}
                >
                  −
                </button>
                {muteKey}
                <output>{volume}%</output>
                <span className={s.user}>Oper1</span>
                <span data-error={problem}>{badge}</span>
                {ptt}
                <time>{clock(state.now)}</time>
                {details}
              </footer>
            </div>
            <div className={s.lights} aria-hidden="true">
              <i data-on={view.rtp} />
              <i data-on={view.keyed} />
              <i data-on={problem} />
            </div>
            <b className={s.logo}>JOTRON</b>
          </div>
        </div>
      )}
      <AudioMonitor
        localOnly
        lang={lang}
        input={{
          audio: listening,
          signal: view.signal,
          sidetone: side && !muted,
          mic: false,
          routes: [listening],
          volumes: [(Number(v.voipVolume) * view.audioGain * volume) / 100],
          side:
            (Number(v.sidetoneLevel) *
              Number(v.voipVolume) *
              (vcs ? returnVolume : volume)) /
            10000,
          tone: 850,
        }}
      />
    </section>
  );
}
