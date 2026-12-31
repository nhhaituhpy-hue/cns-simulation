"use client";

import { useState } from "react";
import { levels, type Unit } from "./engine";
import type { PanelProps } from "./panel";
import { Channels, security } from "./RemoteEditor";
import { alarmTitle, Log } from "./RemoteLog";
import { clock, mhz, Tuning, words, type Lang } from "./RemoteReadouts";
import { applicable } from "./rackMenu";
import { useDeviceEdits } from "./DeviceSettings";
import { OperatorPanel } from "./OperatorPanel";
import s from "./Remote.module.css";

type Props = PanelProps & {
  mode: "rcms" | "mdt" | "rrc" | "vcs";
  onReviewAck?: () => void;
  desk?: ReturnType<typeof useDesk>;
};

export function Remote({ mode, desk, ...props }: Props) {
  const local = useDesk();
  return (
    <div
      className={s.remote}
      lang={props.lang}
      key={`${props.state.scenarioId}:${props.state.runId}`}
    >
      {mode === "rrc" || mode === "vcs" ? (
        <OperatorPanel key={mode} {...props} mode={mode} tx={pathLock(props,"tx","rrc")} rx={pathLock(props,"rx","rrc")} sip={sipStatus(props)} txMode={modeText(props,"tx")} rxMode={modeText(props,"rx")} />
      ) : (
        <Management {...props} desk={desk ?? local} source={mode} />
      )}
    </div>
  );
}

function status(active: boolean, lang: Lang) {
  return words(lang)(
    active ? "Online" : "Offline",
    active ? "Trực tuyến" : "Mất kết nối",
  );
}
function sipStatus({ lang, view, state }: Omit<PanelProps, "send">) {
  const t = words(lang),
    v = state.values;
  if (
    view.sip === "failed" &&
    !v.sipAuth &&
    (v.secure === 3 || v.rxSecure === 3)
  )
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
  if (!view[unit])
    return view[unit === "tx" ? "txBoot" : "rxBoot"]
      ? t("Starting", "Khởi động")
      : "OFF";
  if (state.values[unit + "Service"])
    return t("Service · local only", "Bảo dưỡng · chỉ tại máy");
  if (view[unit === "tx" ? "txStandby" : "rxStandby"]) return "STBY";
  return state.values[unit + "Main"] ? "MAIN" : "NORM";
}
function pathLock(props: PanelProps, u: Unit, source: "rcms" | "mdt" | "rrc") {
  const { view, state, lang } = props,
    v = state.values,
    t = words(lang);
  if (!view[u] || v[u + "Service"]) return modeText(props, u);
  if (!(u === "tx" ? view.txNet : view.rxNet))
    return t("No LAN path", "Không có đường LAN");
  if (source === "rrc") {
    if (view.sip !== "connected") return sipStatus(props);
    if (!view.rtp) return t("RTP unavailable", "Mất RTP");
    if (v[u + "Protocol"] !== "ED137")
      return t("ED-137 disabled", "ED-137 đã tắt");
  } else {
    const secure = v[u === "tx" ? "secure" : "rxSecure"];
    if (source === "rcms" && secure !== 0)
      return t("Secure mode blocks SNMPv1", "Chế độ bảo mật chặn SNMPv1");
    if (source === "mdt" && (secure === 1 || secure === 3))
      return t("Secure mode blocks TCP", "Chế độ bảo mật chặn TCP");
    if (source === "rcms" && v[u + "Snmp"] !== 161)
      return `SNMP ${v[u + "Snmp"]} ≠ 161`;
    if (source === "mdt" && v[u + "Tcp"] !== 3008)
      return `TCP ${v[u + "Tcp"]} ≠ 3008`;
    if (!view[source]) return status(false, lang);
  }
}

type Device = Unit | "psu" | "gateway";
const nodes: Device[] = ["tx", "rx", "psu", "gateway"];
type ManagementSource = "rcms" | "mdt";
type DeviceProps = PanelProps & { device: Device; source: ManagementSource };
function model(device: Device, state: PanelProps["state"]) {
  return {
    tx: "TA-7650",
    rx: "RA-7203",
    psu: String(state.values.psuModel),
    gateway: "Gateway",
  }[device];
}
export function useDesk() {
  const [device, select] = useState<Device>("tx");
  const [removed, hide] = useState<Device[]>([]);
  const [tree, showTree] = useState(false);
  const [filter, search] = useState("");
  const [zoom, scale] = useState(1);
  const [expanded, expand] = useState(false);
  return {
    device,
    select,
    removed,
    hide,
    tree,
    showTree,
    filter,
    search,
    zoom,
    scale,
    expanded,
    expand,
  };
}
function Management(
  props: PanelProps & {
    onReviewAck?: () => void;
    desk: ReturnType<typeof useDesk>;
    source: ManagementSource;
  },
) {
  const { state, view, send, lang, source, desk } = props,
    v = state.values,
    t = words(lang);
  const {
    device,
    select,
    removed,
    hide,
    tree,
    showTree,
    filter,
    search,
    zoom,
    scale,
    expanded,
    expand,
  } = desk;
  const rcms = source === "rcms";
  const app = source.toUpperCase();
  const available = nodes.filter((id) => rcms || !removed.includes(id));
  const current = available.includes(device) ? device : undefined;
  const online = (id: Device): boolean => {
    if (!view[source]) return false;
    if (id === "gateway") return view.sip === "connected";
    if (id === "psu") return view.psuBite && view.psu && online("tx");
    const secure = id === "tx" ? v.secure : v.rxSecure;
    return (
      view[id === "tx" ? "txNet" : "rxNet"] &&
      (rcms
        ? secure === 0 && v[id + "Snmp"] === 161
        : (secure === 0 || secure === 2) && v[id + "Tcp"] === 3008)
    );
  };
  const choose = (id: Device) => {
    select(id);
    showTree(false);
  };
  const workspace = rcms && !expanded;
  const treeOnly = !rcms && (tree || !current);
  const nodeName = (id: Device) =>
    (id === "gateway" ? "" : id.toUpperCase() + " · ") + model(id, state);
  const nodeTree = (
    <section className={s.tree} aria-label={t("Node tree", "Cây thiết bị")}>
      <div className={s.title}>
        {t("Node tree", "Cây thiết bị")}
        <input
          aria-label={t("Filter nodes", "Lọc thiết bị")}
          type="search"
          value={filter}
          onChange={(e) => search(e.target.value)}
          placeholder={t("Filter", "Lọc")}
        />
      </div>
      <div className={s.site}>{app} / TST / Rack 01</div>
      <div className={s.nodes}>
        {available
          .filter((id) =>
            nodeName(id).toLowerCase().includes(filter.toLowerCase()),
          )
          .map((id) => (
            <div key={id}>
              <button
                type="button"
                aria-pressed={id === current}
                onClick={() => choose(id)}
              >
                <i className={s.dot} data-good={online(id)} />
                <b>{nodeName(id)}</b>
                <span>
                  {!online(id)
                    ? "—"
                    : id === "tx" || id === "rx"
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
              key={id}
              type="button"
              onClick={() => {
                hide(removed.filter((k) => k !== id));
                search("");
                choose(id);
              }}
            >
              {t("Add", "Thêm")} {model(id, state)}
            </button>
          ))}
      </div>
    </section>
  );
  return (
    <section className={s.management} aria-label={app}>
      <div className={s.bar}>
        <button
          type="button"
          aria-pressed={rcms ? workspace : treeOnly}
          onClick={() => (rcms ? expand(false) : showTree(true))}
        >
          {rcms
            ? t("Workspace", "Không gian làm việc")
            : t("Tree view", "Cây thiết bị")}
        </button>
        {(!rcms || expanded) &&
          !treeOnly &&
          available.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={current === id}
              onClick={() => choose(id)}
            >
              {nodeName(id)}
            </button>
          ))}
        <time>{clock(state.now)}</time>
        <b>JOTRON</b>
      </div>
      <div className={s.desktop} data-mdt={!workspace}>
        {(workspace || treeOnly) && nodeTree}
        {workspace && (
          <>
            <section
              className={s.map}
              aria-label={t("World map", "Bản đồ thế giới")}
            >
              <div className={s.title}>
                {t("World map", "Bản đồ thế giới")}
                <button
                  type="button"
                  aria-label={t("Zoom out", "Thu nhỏ")}
                  disabled={zoom <= 1}
                  onClick={() => scale(zoom - 1)}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label={t("Zoom in", "Phóng to")}
                  disabled={zoom >= 4}
                  onClick={() => scale(zoom + 1)}
                >
                  +
                </button>
              </div>
              <div className={s.world}>
                <div style={{ transform: `scale(${zoom})` }} />
                <button
                  type="button"
                  aria-label={t("Site TST", "Trạm TST")}
                  data-good={view.rcms}
                  onClick={() => {
                    search("");
                    choose("tx");
                  }}
                >
                  TST
                </button>
              </div>
              <div className={s.legend}>
                {(["lan1", "lan2"] as const).map((key) => (
                  <span key={key}>
                    {key.toUpperCase()} · {status(view[key], lang)}
                  </span>
                ))}
                <span>SNMPv1 · {status(view.snmp, lang)}</span>
              </div>
            </section>
            <section
              className={s.log}
              aria-label={t("Alarm view", "Giám sát báo động")}
            >
              <div className={s.title}>
                {t("Live events", "Sự kiện trực tiếp")}
              </div>
              {view.rcms ? (
                <Log
                  lang={lang}
                  send={send}
                  onReviewAck={props.onReviewAck}
                  online={view.rcms}
                  ackLocked={(alarm) => {
                    const unit =
                      alarm.unit === "rx" ||
                      (alarm.unit === "system" && !view.tx)
                        ? "rx"
                        : "tx";
                    return (
                      (view[unit] && !online(unit)) || !!v[unit + "Service"]
                    );
                  }}
                  history={state.history}
                  events={state.events}
                  now={state.now}
                  alarms={view.alarms}
                />
              ) : (
                <p>{t("Event feed disconnected", "Mất kết nối nhật ký")}</p>
              )}
            </section>
          </>
        )}
        {!treeOnly && current && (
          <section className={s.device} aria-label={t("Device", "Thiết bị")}>
            <div className={s.title}>
              {app} / TST / {model(current, state)}
              {rcms && (
                <button type="button" onClick={() => expand(!expanded)}>
                  {expanded
                    ? t("Restore", "Thu lại")
                    : t("Maximize", "Phóng lớn")}
                </button>
              )}
            </div>
            {online(current) ? (
              <DeviceView
                key={`${current}:${source}`}
                {...props}
                device={current}
              />
            ) : (
              <div className={s.issue} role="status">
                {t("Telemetry unavailable", "Không có dữ liệu giám sát")} ·{" "}
                {current === "tx" || current === "rx"
                  ? pathLock(props, current, source)
                  : status(false, lang)}
              </div>
            )}
          </section>
        )}
      </div>
      <div className={s.footer}>
        {app} · {rcms ? "SNMPv1" : "TCP"} · {status(view[source], lang)}
        <span>Mô phỏng / Simulation</span>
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
  const edit = useDeviceEdits({
    ...props,
    device: device === "rx" ? "rx" : "tx",
    lock,
  });
  const tabs: Record<string, string> = {
    system: t("System", "Hệ thống"),
    bite: "BITE",
    control: t("Control", "Điều khiển"),
    rf: "RF",
    ...(edit.sections.includes("monitor")
      ? { monitor: t("Monitor", "Giám sát") }
      : {}),
    interface: t("Interface", "Giao tiếp"),
    snmp: "SNMP",
    voip: "VoIP",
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
        (v.audioSource === "VoIP" ||
          v.audioSource === "IpTRx" ||
          v.keySource !== "Mic" ||
          v.sipEnabled);
  const alarms = view.alarms.filter(
    (a) => a.unit === (device === "gateway" ? "system" : device),
  );
  return (
    <>
      {radio && edit.toolbar}
      <div className={s.content}>
        {radio && (
          <div className={s.mirror}>
            <b>{device === "tx" ? "TRANSMITTER" : "RECEIVER"}</b>
            <div className={s.display} data-on={view[device]}>
              <span>
                {device.toUpperCase()} · {v[device + "Modulation"]} ·{" "}
                {device === "tx" ? view.txSource : view.rxSource}
              </span>
              {view[device] && (
                <Tuning
                  khz={v[device + "Frequency"]}
                  channels={state.channels[device]}
                  lang={lang}
                />
              )}
              <b>{modeText(props, device)}</b>
            </div>
            <div className={s.keys} aria-hidden="true">
              {device === "tx" && <span>PTT</span>}
              <span>◀</span>
              <span>＊</span>
              <span>▶</span>
            </div>
            <div className={s.lamps}>
              {Object.entries({
                ...(device === "tx" ? { LOW: view.low } : { SQ: view.sq }),
                AL: applicable({ unit: device, view }).some(
                  (a) => a.severity === "alarm",
                ),
                REM:
                  v[device + "Service"] ||
                  ((device !== "tx" || v.audioSource !== "Modgen") &&
                    (remote || sip)),
                STBY: device === "tx" ? view.txStandby : view.rxStandby,
                ...(device === "tx"
                  ? { OUT: view.keyed && view.watts > 0, SWR: view.swr > 3 }
                  : {}),
              }).map(([key, on]) => (
                <span
                  key={key}
                  data-lit={view[device] && !!on}
                  data-color={
                    key === "AL" ||
                    key === "SWR" ||
                    (key === "REM" && v[device + "Service"])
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
            <b>JOTRON</b>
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
              <button
                type="button"
                key={key}
                aria-pressed={key === tab}
                onClick={() => pick(key)}
              >
                {title}
              </button>
            ))}
          </div>
        )}
        {radio && edit.sections.includes(tab) ? (
          <>
            <div className={s.site}>
              {t("Access", "Quyền")}: {v[device + "Level"]}
            </div>
            {tab === "control" && (
              <div className={s.memory}>
                <Channels
                  channels={state.channels}
                  unit={device}
                  lang={lang}
                  send={send}
                  source={source}
                  start={
                    state.channels[device].indexOf(
                      Number(v[device + "Frequency"]),
                    ) + 1 || 1
                  }
                  disabled={
                    edit.dirty ||
                    !!lock ||
                    (!!state.allowed && !state.allowed.includes("recall"))
                  }
                  canStore={
                    !edit.dirty &&
                    !lock &&
                    levels.indexOf(String(v[device + "Level"])) >= 1 &&
                    (!state.allowed || state.allowed.includes("store"))
                  }
                />
              </div>
            )}
            {edit.fields(tab)}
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
              <div
                className={s.incident}
                key={a.id}
                data-tone={a.severity === "alarm" ? "bad" : "warn"}
              >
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
                  {t("Inspect", "Xem lỗi")}
                </button>
                {inspected === a.id && (
                  <div>
                    {t("Module", "Khối")} ·{" "}
                    {lang === "vi"
                      ? (moduleVi[a.module] ?? a.module)
                      : a.module}{" "}
                    · {a.title} · {a.severity.toUpperCase()}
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

function Measurements({
  device,
  state,
  view,
  lang,
  bite,
}: DeviceProps & { bite: boolean }) {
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
          <dd>
            {view[device] ? clock(state.now - state.started[device]) : "—"}
          </dd>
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
          <dd>{view.measuredSwr === null ? "—" : `${view.measuredSwr}:1`}</dd>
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
            {state.connections.ac ? v.acVoltage : "—"} V /{" "}
            {state.connections.dc ? v.dcVoltage : "—"} V
          </dd>
        </>
      )}
      <dt>{t("Temperature", "Nhiệt độ")}</dt>
      <dd>{tx ? v.temperature : v[device + "Temperature"]} °C</dd>
      <dt>{t("Voltage / current", "Áp / dòng")}</dt>
      <dd>
        {device === "rx" ? v.rx12V : view.volts} V /{" "}
        {device === "rx" ? view.rxCurrent : view.txCurrent} A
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
