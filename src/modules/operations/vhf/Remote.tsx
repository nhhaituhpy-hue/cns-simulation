"use client";

import { useState } from "react";
import { levels, params, type Unit } from "./engine";
import type { PanelProps } from "./panel";
import { Channels, fieldLock, Setting, Editor, security } from "./RemoteEditor";
import { alarmTitle, Log } from "./RemoteLog";
import { clock, mhz, Tuning, words, type Lang } from "./RemoteReadouts";
import { applicable } from "./rackMenu";
import { RrcPtt } from "./RrcPtt";
import s from "./Remote.module.css";

type Props = PanelProps & { mode: "rcms" | "rrc" };

export function Remote({ mode, ...props }: Props) {
  return (
    <div className={s.remote} lang={props.lang} key={`${props.state.scenarioId}:${props.state.runId}`}>
      {mode === "rrc" ? <Rrc {...props} /> : <Management {...props} />}
    </div>
  );
}

function status(active: boolean, lang: Lang) {
  return words(lang)(active ? "Online" : "Offline", active ? "Trực tuyến" : "Mất kết nối");
}
function sipStatus({ lang, view, state }: Omit<PanelProps, "send">) {
  const t = words(lang),
    v = state.values;
  if (view.sip === "failed" && !v.sipAuth && (v.secure === 3 || v.rxSecure === 3))
    return t("SIP auth required", "Cần xác thực SIP");
  return {
    connected: t("Connected", "Đã kết nối"),
    connecting: t("Connecting", "Đang kết nối"),
    failed: t("Failed", "Lỗi phiên"),
    disconnected: t("Disconnected", "Ngắt kết nối"),
  }[view.sip];
}
function modeText({ view, state, lang }: Omit<PanelProps, "send">, unit: Unit) {
  const t = words(lang);
  if (!view[unit]) return view[unit === "tx" ? "txBoot" : "rxBoot"] ? t("Starting", "Khởi động") : "OFF";
  if (state.values[unit + "Service"]) return t("Service · local only", "Bảo dưỡng · chỉ tại máy");
  if (view[unit === "tx" ? "txStandby" : "rxStandby"]) return "STBY";
  return state.values[unit + "Main"] ? "MAIN" : "NORM";
}
function pathLock(props: PanelProps, u: Unit, source: "rcms" | "mdt" | "rrc") {
  const { view, state, lang } = props,
    v = state.values,
    t = words(lang);
  if (!view[u] || v[u + "Service"]) return modeText(props, u);
  if (!(u === "tx" ? view.txNet : view.rxNet)) return t("No LAN path", "Không có đường LAN");
  if (source === "rrc") {
    if (view.sip !== "connected") return sipStatus(props);
    if (!view.rtp) return t("RTP unavailable", "Mất RTP");
    if (v[u + "Protocol"] !== "ED137") return t("ED-137 disabled", "ED-137 đã tắt");
  } else {
    const secure = v[u === "tx" ? "secure" : "rxSecure"];
    if (source === "rcms" && secure !== 0)
      return t("Secure mode blocks SNMPv1", "Chế độ bảo mật chặn SNMPv1");
    if (source === "mdt" && (secure === 1 || secure === 3))
      return t("Secure mode blocks TCP", "Chế độ bảo mật chặn TCP");
    if (source === "rcms" && v[u + "Snmp"] !== 161) return `SNMP ${v[u + "Snmp"]} ≠ 161`;
    if (source === "mdt" && v[u + "Tcp"] !== 3008) return `TCP ${v[u + "Tcp"]} ≠ 3008`;
    if (!view[source]) return status(false, lang);
  }
}

function Rrc(props: PanelProps) {
  const { state, view, send, lang } = props,
    v = state.values,
    t = words(lang);
  const [target, select] = useState<Unit | undefined>();
  const [details, show] = useState(false);
  const tx = pathLock(props, "tx", "rrc"),
    rx = pathLock(props, "rx", "rrc");
  const lock = target === "tx" ? tx : target === "rx" ? rx : tx || rx;
  const canRecall = !lock && (!state.allowed || state.allowed.includes("recall"));
  const sq = params.find((p) => p.key === "squelch")!;
  const sqLock = fieldLock({ values: v, unit: "rx", lang, allowed: state.allowed, lock: rx }, sq);
  const p = params.find((p) => p.key === target + "Frequency");
  const start = state.channels[target ?? "tx"].indexOf(Number(v[(target ?? "tx") + "Frequency"])) + 1;
  const on = (flag: boolean) => t(flag ? "On" : "Off", flag ? "Bật" : "Tắt");
  const ptt = state.held.rrc !== undefined;
  const problem = view.alarms.some((a) => a.severity === "alarm");
  return (
    <div className={s.bezel}>
      <div className={s.console}>
        <div className={s.radio}>
          <div className={s.band}>
            VHF <b>01</b> · TST / TR-7750
          </div>
          <div className={s.pair}>
            {(["rx", "tx"] as const).map((u) => (
              <div key={u}>
                <div className={s.radioName}>
                  {u === "tx" ? "TX · TA-7650" : "RX · RA-7203"} <b>{modeText(props, u)}</b>
                </div>
                <Tuning khz={v[u + "Frequency"]} channels={state.channels[u]} lang={lang} />
              </div>
            ))}
          </div>
          <div className={s.targets} role="group" aria-label={t("Tuning target", "Chọn máy chỉnh tần số")}>
            <button type="button" aria-pressed={target === "rx"} onClick={() => select("rx")}>
              Rx
            </button>
            <button type="button" aria-pressed={target === "tx"} onClick={() => select("tx")}>
              Tx
            </button>
            <button type="button" aria-pressed={!target} onClick={() => select(undefined)}>
              TRx
            </button>
            <button
              type="button"
              aria-expanded={details}
              onClick={() => show(!details)}
              aria-label={t("Voice connection details", "Chi tiết kết nối thoại")}
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M9 3V1h6v2l3 2 2-1 3 5-2 1v4l2 1-3 5-2-1-3 2v2H9v-2l-3-2-2 1-3-5 2-1v-4L1 9l3-5 2 1z" />
                <circle cx="12" cy="12" r="4" />
              </svg>
            </button>
          </div>
          <div className={s.tune}>
            <span>
              {t("Preset", "Kênh nhớ")} · {target?.toUpperCase() ?? "TX + RX"}
            </span>
            <Channels
              key={`${target}:${start}`}
              unit={target}
              start={start || 1}
              channels={state.channels}
              disabled={!canRecall}
              source="rrc"
              lang={lang}
              send={send}
            />
            {target && p ? (
              <Setting
                key={`${p.key}:${v[p.key]}`}
                param={p}
                send={send}
                lang={lang}
                source="rrc"
                value={v[p.key]}
                stored={state.stored[p.key]}
                lock={fieldLock({ unit: target, lang, lock, allowed: state.allowed, values: v }, p)}
              />
            ) : (
              <small>{t("Select Rx or Tx to dial a frequency.", "Chọn Rx hoặc Tx để nhập tần số.")}</small>
            )}
          </div>
          <div className={s.operations}>
            <button
              type="button"
              title={sqLock}
              disabled={!!sqLock}
              aria-pressed={!!v.squelch}
              onClick={() =>
                send({ type: "set", source: "rrc", unit: "rx", key: "squelch", value: !v.squelch })
              }
            >
              {t("Squelch", "Khóa nhiễu")} · {on(!!v.squelch)}
            </button>
            <RrcPtt
              engineFrame={state}
              disabled={!!tx || view.txStandby}
              send={send}
              lang={lang}
              active={ptt}
            />
          </div>
          {view.timeout && (
            <b role="alert">{t("TX timeout · release PTT", "Hết thời gian phát · nhả PTT")}</b>
          )}
          {tx && <div>TX · {tx}</div>}
          {sqLock && <div>RX · {sqLock}</div>}
        </div>
        <div className={s.voice}>
          <div className={s.band}>VCS · ED-137C</div>
          <dl className={s.facts}>
            <dt>SIP</dt>
            <dd data-good={view.sip === "connected"}>
              {sipStatus(props)} · {view.sessions}/{view.maxSessions}
            </dd>
            <dt>LAN1</dt>
            <dd data-good={view.lan1}>{status(view.lan1, lang)}</dd>
            <dt>LAN2</dt>
            <dd data-good={view.lan2}>{status(view.lan2, lang)}</dd>
            <dt>RTP / SCT</dt>
            <dd>
              {on(view.rtp)} / {on(view.sct)}
            </dd>
            <dt>RX · SQ</dt>
            <dd>
              {view.sq ? t("Open", "Mở") : t("Closed", "Đóng")} · {view.measuredRssi} dBµV
            </dd>
            <dt>RX · VoIP</dt>
            <dd>
              {on(view.voip)} · {v.voipVolume}%
            </dd>
            <dt>TX · OUT</dt>
            <dd>
              {view.watts} W{view.low && " · LOW"}
            </dd>
            <dt>{t("Sidetone", "Nghe lại")}</dt>
            <dd>
              {on(view.sidetone && ptt)} · {v.sidetoneLevel}%
            </dd>
            {details && (
              <>
                <dt>{t("Delay / jitter", "Trễ / jitter")}</dt>
                <dd>
                  {v.delayMs} / {v.jitterMs} ms
                </dd>
                <dt>{t("Recorder", "Luồng ghi")}</dt>
                <dd>{on(view.recorder)}</dd>
                <dt>{t("Audio input", "Ngõ vào âm thanh")}</dt>
                <dd>{view.audioInput}</dd>
                <dt>{t("TX timeout", "Giới hạn phát")}</dt>
                <dd>{v.txTimeout} s</dd>
              </>
            )}
          </dl>
          {details && (
            <div className={s.rrcOptions}>
              {(["tx", "rx"] as const).map((unit) => {
                const key = unit + "Standby";
                const param = params.find((item) => item.key === key)!;
                const reason = fieldLock(
                  { unit, lang, values: v, allowed: state.allowed, lock: unit === "tx" ? tx : rx },
                  param,
                );
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!!reason}
                    title={reason}
                    aria-pressed={!!v[key]}
                    onClick={() => send({ type: "set", source: "rrc", unit, key, value: !v[key] })}
                  >
                    {unit.toUpperCase()} · {t("Standby", "Chế độ chờ")} · {on(!!v[key])}
                  </button>
                );
              })}
              {["voipVolume", "sidetoneLevel"].map((key) => {
                const param = params.find((item) => item.key === key)!;
                const unit = key === "voipVolume" ? "rx" : "tx";
                return (
                  <Setting
                    key={`${key}:${v[key]}`}
                    param={param}
                    send={send}
                    source="rrc"
                    lang={lang}
                    value={v[key]}
                    stored={state.stored[key]}
                    lock={fieldLock(
                      { unit, lang, values: v, allowed: state.allowed, lock: unit === "tx" ? tx : rx },
                      param,
                    )}
                  />
                );
              })}
            </div>
          )}
          {view.backup && <b>{t("Backup active", "Đang dùng máy dự phòng")}</b>}
          {view.alarms.map((a) => (
            <div key={a.id} data-tone={a.severity === "alarm" ? "bad" : "warn"}>
              {a.unit.toUpperCase()} · {alarmTitle(a, lang)}
            </div>
          ))}
        </div>
        <div className={s.base}>
          <span>RRC / TST</span>
          <span data-good={view.voip}>RX · {on(view.voip)}</span>
          <span data-good={view.keyed}>
            PTT · {on(ptt)} / TX · {on(view.keyed)}
          </span>
          <span>
            {t("Alarms", "Báo động")} · {view.alarms.length}
          </span>
          <time>{clock(state.now)}</time>
        </div>
      </div>
      <div className={s.lenses} aria-hidden="true">
        <i data-on={view.sip === "connected"} />
        <i data-on={view.keyed} />
        <i data-on={problem} />
      </div>
      <div className={s.stamp}>
        <b>JOTRON</b> Mô phỏng / Simulation
      </div>
    </div>
  );
}

type Device = Unit | "psu" | "gateway";
const nodes: Device[] = ["tx", "rx", "psu", "gateway"];
type ManagementSource = "rcms" | "mdt";
type DeviceProps = PanelProps & { device: Device; source: ManagementSource };
function model(device: Device, state: PanelProps["state"]) {
  return { tx: "TA-7650", rx: "RA-7203", psu: String(state.values.psuModel), gateway: "Gateway" }[device];
}
function Management(props: PanelProps) {
  const { state, view, send, lang } = props,
    v = state.values,
    t = words(lang);
  const [source, choose] = useState<ManagementSource>("rcms");
  const [device, select] = useState<Device>("tx");
  const [removed, hide] = useState<Device[]>([]);
  const rcms = source === "rcms";
  const available = nodes.filter((id) => rcms || !removed.includes(id));
  const current = available.includes(device) ? device : available[0];
  const mode = view.tx ? v.secure : v.rxSecure;
  const offlineReason =
    !view.tx && !view.rx
      ? t("No radio powered", "Cả hai máy đều tắt")
      : !view.lan1 && !view.lan2
        ? t("No LAN path", "Không có đường LAN")
        : mode !== 0 && (rcms || mode !== 2)
          ? `${t("Secure mode", "Bảo mật")} · ${security(mode, lang)}`
          : rcms
            ? t("Check SNMPv1 and LAN", "Kiểm tra SNMPv1 và LAN")
            : t("Check TCP and LAN", "Kiểm tra TCP và LAN");
  const online = (id: Device) => {
    if (id === "gateway") return view.sip === "connected";
    if (id === "psu") return view[source] && view.psuBite && view.psu;
    const secure = id === "tx" ? v.secure : v.rxSecure;
    return (
      view[source] &&
      (id === "tx" ? view.txNet : view.rxNet) &&
      (rcms
        ? secure === 0 && v[id + "Snmp"] === 161
        : (secure === 0 || secure === 2) && v[id + "Tcp"] === 3008)
    );
  };
  return (
    <section className={s.management}>
      <div className={s.bar}>
        {(["rcms", "mdt"] as const).map((app) => (
          <button key={app} type="button" aria-pressed={source === app} onClick={() => choose(app)}>
            {app.toUpperCase()}
          </button>
        ))}
        <span>
          {rcms ? "SNMPv1" : "TCP"} · {status(view[source], lang)}
        </span>
        <time>{clock(state.now)}</time>
        <b>JOTRON</b>
        <span>Mô phỏng / Simulation</span>
      </div>
      {!view[source] && (
        <div className={s.issue} role="status">
          {offlineReason} · {t("Read-only simulation", "Mô phỏng chỉ đọc")}
        </div>
      )}
      <div className={s.desktop} data-mdt={!rcms}>
        <section className={s.tree}>
          <div className={s.title}>{t("Node tree", "Cây thiết bị")} · TST</div>
          <div className={s.site}>
            {t("Site", "Trạm")} TST <span>›</span> Rack 01
          </div>
          <div className={s.nodes}>
            {available.map((id) => (
              <div key={id}>
                <button type="button" aria-pressed={id === current} onClick={() => select(id)}>
                  <i className={s.dot} data-good={online(id)} />
                  <b>
                    {id !== "gateway" && id.toUpperCase() + " · "}
                    {model(id, state)}
                  </b>
                  <span>
                    {id === "tx" || id === "rx"
                      ? `${mhz(v[id + "Frequency"])} · ${modeText(props, id)}`
                      : id === "psu"
                        ? `${view.volts} V`
                        : sipStatus(props)}
                  </span>
                  <small>{status(online(id), lang)}</small>
                </button>
                {!rcms && (
                  <button
                    type="button"
                    aria-label={`${t("Remove", "Gỡ")} ${model(id, state)}`}
                    onClick={() => hide([...removed, id])}
                  >
                    −
                  </button>
                )}
              </div>
            ))}
            {!rcms &&
              removed.map((id) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => {
                    hide(removed.filter((x) => x !== id));
                    select(id);
                  }}
                >
                  {t("Add", "Thêm")} {model(id, state)}
                </button>
              ))}
          </div>
        </section>
        {rcms && (
          <section className={s.map}>
            <div className={s.title}>{t("Map · logical links", "Bản đồ · liên kết logic")}</div>
            <div className={s.topology}>
              <b>
                RCMS
                <br />
                TST
              </b>
              <div>
                {(["lan1", "lan2"] as const).map((link) => (
                  <span key={link} data-good={view[link]}>
                    {link.toUpperCase()} · {status(view[link], lang)}
                  </span>
                ))}
              </div>
              <b>
                Rack 01
                <br />
                TR-7750
              </b>
            </div>
            <div className={s.legend}>
              {v.dualLan ? "Dual MAC" : "LAN1"} · SNMPv1 {status(view.snmp, lang)} · TCP{" "}
              {status(view.tcp, lang)} · SIP {sipStatus(props)}
            </div>
          </section>
        )}
        {rcms && (
          <section className={s.log}>
            <div className={s.title}>{t("Alarm view", "Giám sát báo động")}</div>
            <Log
              lang={lang}
              send={send}
              online={view.rcms}
              ackLocked={(alarm) =>
                !!v[(alarm.unit === "rx" || (alarm.unit === "system" && !view.tx) ? "rx" : "tx") + "Service"]
              }
              history={state.history}
              events={state.events}
              now={state.now}
              alarms={view.alarms}
            />
          </section>
        )}
        <section className={s.device}>
          {current ? (
            <DeviceView key={`${current}:${source}`} {...props} device={current} source={source} />
          ) : (
            <p>{t("Add a device to MDT.", "Thêm thiết bị vào MDT.")}</p>
          )}
        </section>
      </div>
    </section>
  );
}

const moduleVi: Record<string, string> = {
  PA: "Khối khuếch đại công suất",
  Modulator: "Bộ điều chế",
  Keying: "Kích phát",
  "RF Frontend": "Đầu vào cao tần",
  Power: "Nguồn",
  Control: "Điều khiển",
  Squelch: "Khóa nhiễu",
  Management: "Quản lý",
};
function DeviceView(props: DeviceProps) {
  const { device, source, state, view, lang, send } = props,
    v = state.values,
    t = words(lang);
  const [inspected, inspect] = useState("");
  const [tab, pick] = useState(source === "mdt" ? "control" : "system");
  const radio = device === "tx" || device === "rx";
  const lock = radio ? pathLock(props, device, source) : undefined;
  const tabs: Record<string, string> = {
    system: t("System", "Hệ thống"),
    bite: "BITE",
    control: t("Control", "Điều khiển"),
    network: t("Connections", "Kết nối"),
  };
  const sip =
    radio &&
    view.sip === "connected" &&
    (device === "tx" ? view.txNet : view.rxNet) &&
    v[device + "Protocol"] === "ED137";
  const remote =
    device === "rx"
      ? v.lineOut || v.voipOut
      : v.audioSource !== "Mic" &&
        (v.audioSource === "VoIP" || v.audioSource === "IpTRx" || v.keySource !== "Mic" || v.sipEnabled);
  const alarms = view.alarms.filter((a) => a.unit === (device === "gateway" ? "system" : device));
  return (
    <>
      <div className={s.title}>
        {source.toUpperCase()} / TST / {model(device, state)}
      </div>
      <div className={s.content}>
        {radio && (
          <div className={s.mirror}>
            <div className={s.display} data-on={view[device]}>
              <span>
                {device.toUpperCase()} · {v[device + "Modulation"]} ·{" "}
                {device === "tx" ? view.txSource : view.rxSource}
              </span>
              {view[device] && (
                <Tuning khz={v[device + "Frequency"]} channels={state.channels[device]} lang={lang} />
              )}
              <b>{modeText(props, device)}</b>
            </div>
            <div className={s.lamps}>
              {Object.entries({
                ...(device === "tx" ? { LOW: view.low } : { SQ: view.sq }),
                AL: applicable({ unit: device, view }).some((a) => a.severity === "alarm"),
                REM:
                  v[device + "Service"] ||
                  ((device !== "tx" || v.audioSource !== "Modgen") && (remote || sip)),
                STBY: device === "tx" ? view.txStandby : view.rxStandby,
                ...(device === "tx" ? { OUT: view.keyed && view.watts > 0, SWR: view.swr > 3 } : {}),
              }).map(([key, on]) => (
                <span
                  key={key}
                  data-lit={view[device] && !!on}
                  data-color={
                    key === "AL" || key === "SWR" || (key === "REM" && v[device + "Service"])
                      ? "red"
                      : key === "REM" && sip
                        ? "green"
                        : "amber"
                  }
                >
                  {key}
                </span>
              ))}
            </div>
          </div>
        )}
        {radio && lock && (
          <div className={s.issue}>
            {device.toUpperCase()} · {lock}
          </div>
        )}
        {radio && (
          <div className={s.tabs}>
            {Object.entries(tabs).map(([key, title]) => (
              <button type="button" key={key} aria-pressed={key === tab} onClick={() => pick(key)}>
                {title}
              </button>
            ))}
          </div>
        )}
        {radio && tab === "control" ? (
          <>
            <div className={s.site}>
              {t("Access", "Quyền")}: {v[device + "Level"]}
            </div>
            <div className={s.memory}>
              <Channels
                channels={state.channels}
                unit={device}
                lang={lang}
                send={send}
                source={source}
                start={state.channels[device].indexOf(Number(v[device + "Frequency"])) + 1 || 1}
                disabled={!!lock || (!!state.allowed && !state.allowed.includes("recall"))}
                canStore={
                  !lock &&
                  levels.indexOf(String(v[device + "Level"])) >= 1 &&
                  (!state.allowed || state.allowed.includes("store"))
                }
              />
            </div>
            <Editor
              unit={device}
              values={v}
              stored={state.stored}
              allowed={state.allowed}
              source={source}
              lang={lang}
              send={send}
              lock={lock}
            />
          </>
        ) : (
          <div className={s.readings}>
            {device === "gateway" || (tab === "network" && radio) ? (
              <Network {...props} />
            ) : (
              <Measurements {...props} bite={tab === "bite"} />
            )}
            <div className={s.site}>
              {t("Alarms / alerts", "Báo động / cảnh báo")} · {alarms.length}
            </div>
            {alarms.map((a) => (
              <div className={s.incident} key={a.id} data-tone={a.severity === "alarm" ? "bad" : "warn"}>
                <b>
                  {a.module} · {alarmTitle(a, lang)}
                </b>{" "}
                · PDF {a.page} {a.ack && "· ACK"}
                <button
                  type="button"
                  disabled={!view[source]}
                  aria-expanded={inspected === a.id}
                  onClick={() => {
                    if (inspected === a.id) inspect("");
                    else {
                      inspect(a.id);
                      send({ type: "inspect", key: a.id, source });
                    }
                  }}
                >
                  {t("Inspect", "Kiểm tra")}
                </button>
                {inspected === a.id && (
                  <div>
                    {t("Module", "Khối")} · {lang === "vi" ? (moduleVi[a.module] ?? a.module) : a.module} ·{" "}
                    {a.title} · {a.severity.toUpperCase()}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Measurements({ device, state, view, lang, bite }: DeviceProps & { bite: boolean }) {
  const v = state.values,
    t = words(lang),
    tx = device === "tx";
  const radio = device === "tx" || device === "rx";
  return (
    <dl className={s.facts}>
      {!bite && (
        <>
          <dt>{t("Serial / profile", "Số máy / cấu hình")}</dt>
          <dd>TST-{device.toUpperCase()}-01</dd>
          <dt>Firmware</dt>
          <dd>{radio ? "TST-SIM" : "—"}</dd>
        </>
      )}
      {radio && (
        <>
          <dt>{t("Uptime", "Thời gian chạy")}</dt>
          <dd>{view[device] ? clock(state.now - state.started[device]) : "—"}</dd>
          <dt>{t("Mode", "Chế độ")}</dt>
          <dd>{modeText({ state, view, lang }, device)}</dd>
          <dt>LAN1 / LAN2</dt>
          <dd>
            {tx ? v.ip1 : v.rxIp1} / {tx ? v.ip2 : v.rxIp2}
          </dd>
          <dt>SIP</dt>
          <dd>{sipStatus({ state, view, lang })}</dd>
        </>
      )}
      {tx ? (
        <>
          <dt>{t("Set / measured", "Đặt / đo")}</dt>
          <dd>
            {v.txPower} dBm / {view.watts} W
          </dd>
          <dt>SWR</dt>
          <dd>{view.swr}:1</dd>
          <dt>{t("Modulation", "Điều chế")}</dt>
          <dd>{view.modulation}%</dd>
        </>
      ) : device === "rx" ? (
        <>
          <dt>RSSI / S/N</dt>
          <dd>
            {view.measuredRssi} dBµV / {v.sn} dB
          </dd>
          <dt>SQ · {v.sqMode}</dt>
          <dd>{view.sq ? t("Open", "Mở") : t("Closed", "Đóng")}</dd>
          <dt>{t("Thresholds", "Ngưỡng")}</dt>
          <dd>
            {v.rssiThreshold} dBµV / {v.snThreshold} dB
          </dd>
        </>
      ) : (
        <>
          <dt>RS485 / REM</dt>
          <dd>{status(view.psuBite, lang)}</dd>
          <dt>AC / DC</dt>
          <dd>
            {state.connections.ac ? v.acVoltage : "—"} V / {state.connections.dc ? v.dcVoltage : "—"} V
          </dd>
        </>
      )}
      <dt>{t("Temperature", "Nhiệt độ")}</dt>
      <dd>{tx ? v.temperature : v[device + "Temperature"]} °C</dd>
      <dt>{t("Voltage / current", "Áp / dòng")}</dt>
      <dd>
        {device === "rx" ? v.rx12V : view.volts} V / {device === "rx" ? view.rxCurrent : view.txCurrent} A
      </dd>
      {bite && radio && (
        <>
          <dt>12 V / 5 V / 3.3 V</dt>
          <dd>
            {v[device + "12V"]} / {v[device + "5V"]} / {v[device + "3V3"]} V
          </dd>
          <dt>LO</dt>
          <dd>{v[device + "LoLevel"]} dBm</dd>
          {tx ? (
            <>
              <dt>−5 V</dt>
              <dd>{v.txMinus5V} V</dd>
            </>
          ) : (
            <>
              <dt>LNA / IF</dt>
              <dd>
                {v.lnaCurrent} / {v.ifCurrent} mA
              </dd>
            </>
          )}
        </>
      )}
    </dl>
  );
}

function Network(props: DeviceProps) {
  const { device, state, view, lang } = props,
    t = words(lang),
    v = state.values;
  return (
    <dl className={s.facts}>
      {device === "gateway" && (
        <>
          <dt>Gateway</dt>
          <dd>{t("Logical TST path", "Đường logic TST")}</dd>
        </>
      )}
      <dt>LAN1 · TX / RX</dt>
      <dd>
        {v.ip1} / {v.rxIp1} · {status(view.lan1, lang)}
      </dd>
      <dt>LAN2 · TX / RX</dt>
      <dd>
        {v.ip2} / {v.rxIp2} · {status(view.lan2, lang)}
      </dd>
      <dt>TX · {t("Secure mode", "Bảo mật")}</dt>
      <dd>{security(v.secure, lang)}</dd>
      <dt>RX · {t("Secure mode", "Bảo mật")}</dt>
      <dd>{security(v.rxSecure, lang)}</dd>
      <dt>SNMPv1 / TCP</dt>
      <dd>
        {status(view.snmp, lang)} / {status(view.tcp, lang)}
      </dd>
      <dt>SIP · ED-137C</dt>
      <dd>
        {sipStatus(props)} · {view.sessions}/{view.maxSessions}
      </dd>
      <dt>RTP</dt>
      <dd>{status(view.rtp, lang)}</dd>
      <dt>{t("Delay / jitter", "Trễ / jitter")}</dt>
      <dd>
        {v.delayMs} / {v.jitterMs} ms
      </dd>
      <dt>{t("Recorder stream", "Luồng ghi")}</dt>
      <dd>{status(view.recorder, lang)}</dd>
    </dl>
  );
}
