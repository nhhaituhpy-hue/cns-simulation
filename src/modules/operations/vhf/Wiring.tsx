import { useState } from "react";
import type { PanelProps } from "./panel";
import { frequency } from "./engine";
import css from "./wiring.module.css";

export type Panel = "rack" | "rear" | "diagram" | "rcms" | "rrc";
type Contact = [
  key: string,
  label: string,
  style: string,
  page: number,
  signals: string,
];
const lan = "1/2 TX± · 3/6 RX±";
const link = "1/2 RS485± · 3/6 LINE± · 4 TX_BUSY · 5 RX_BUSY · 7 ALARM · 8 GND";
const rem = "1/2 RS485± · 3/6 LINE± · 4 TX_KEY · 5 RX_BUSY · 7 ALARM · 8 GND";
const dc = "1 + · 2 GND · 3 NC";
const mains = "IEC C14 · 85–264 VAC · 47–63 Hz";
const bank = (tx: boolean): Contact[] => [
  ["lan1", "LAN 1", "rj", tx ? 34 : 44, lan],
  ["lan2", "LAN 2", "rj", tx ? 34 : 44, lan + " · 7/8 ALARM_P/N (NO)"],
  [
    "aux",
    "AUX",
    "rj",
    tx ? 35 : 45,
    tx
      ? "1 GPO · 2 MONITOR · 3 SELECT · 6 TXLOW/GPIO"
      : "1 GPO · 2 SQ OUT · 3 SELECT · 6 AGC OUT",
  ],
  tx ? ["rem", "REM", "rj", 37, rem] : ["link", "REM", "rj", 46, link],
];
const wiring: {
  unit: string;
  model: string;
  ports: Contact[];
  side: Contact[];
}[] = [
  {
    unit: "TX",
    model: "TA-7650",
    ports: [
      ["txAnt", "ANTENNA", "rf", 32, "N · 50 Ω"],
      ["", "RECEIVER", "rf", 32, "BNC · RX"],
      ["txDc", "DC IN", "dc", 33, dc],
    ],
    side: [...bank(true), ["link", "RX", "rj", 38, link]],
  },
  {
    unit: "PSU",
    model: "PSU-7006",
    ports: [
      ["txDc", "DC OUTPUT", "dc", 49, dc],
      ["dc", "DC INPUT", "dc", 48, "19.0–31.2 VDC · " + dc],
      ["ac", "AC INPUT", "ac", 49, mains],
    ],
    side: [
      ["rem", "REM1", "rj", 193, "TX REM ↔ PSU REM1 · " + rem],
      ["rem2", "REM2", "rj", 50, "2W · " + rem],
    ],
  },
  {
    unit: "RX",
    model: "RA-7203",
    ports: [
      ["rxAnt", "ANTENNA", "rf", 42, "N · 50 Ω"],
      ["rxDc", "DC IN", "dc", 43, "19.0–31.2 VDC · " + dc],
      ["rxAc", "AC IN", "ac", 43, mains],
    ],
    side: bank(false),
  },
];
const patch: Contact[] = [
  ["alarm", "ALARM", "rj", 34, "LAN 2 · 7/8"],
  ["select", "SELECT", "rj", 35, "AUX · 3"],
  ["mic", "MIC", "dc", 31, "1/2 MIC · 4/8 PTT"],
  ["headset", "HEADSET", "dc", 41, "3/6 Headset ± · 8 GND"],
];

export function Rear({ state, send, lang }: PanelProps) {
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [detail, show] = useState<Contact>(wiring[0].side[4]);
  const contact = (unit: string, port: Contact) => {
    const [base, label, kind, page, pins] = port;
    const key = base || (state.values.sharedAntenna ? "rxAnt" : "");
    const probe: Contact = [key, label, kind, page, pins];
    const plugged = !!state.connections[key];
    const title = key
      ? plugged
        ? t("Đã cắm", "Connected")
        : t("Đã rút", "Disconnected")
      : t("TST dùng hai anten riêng", "TST uses separate antennas");
    return (
      <button
        type="button"
        key={label}
        aria-label={unit + " " + label}
        aria-pressed={key ? plugged : undefined}
        title={`${title} · ${pins} · PDF ${page}`}
        onFocus={() => show(probe)}
        onClick={() => {
          show(probe);
          if (key)
            send({ type: "connect", source: "rear", key, value: !plugged });
        }}
      >
        <i aria-hidden="true" className={css[kind]} />
        <span>{label}</span>
      </button>
    );
  };
  return (
    <section aria-label={t("Đấu nối VHF", "VHF wiring")} className={css.rear}>
      <div className={css.chassis}>
        {wiring.map(({ unit, model, ports, side }) => (
          <div key={unit} data-unit={unit} className={css.plate}>
            <header>{unit === "PSU" ? state.values.psuModel : model}</header>
            <div className={css.sockets}>
              {ports.map((port) => contact(unit, port))}
              {unit === "TX" && <div className={css.fan} aria-hidden="true" />}
            </div>
            <div className={css.bank}>
              {side.map((port) => contact(unit, port))}
            </div>
          </div>
        ))}
      </div>
      <div className={css.patch}>
        {patch.map((port) => contact("TST", port))}
      </div>
      <div className={css.probe} aria-live="polite">
        <strong>
          {detail[1]} ·{" "}
          {detail[0]
            ? state.connections[detail[0]]
              ? t("Đã cắm", "Connected")
              : t("Đã rút", "Disconnected")
            : t("Hai anten riêng", "Separate antennas")}
        </strong>
        <span>{detail[4]}</span>
        <span>PDF {detail[3]}</span>
      </div>
      <div className={css.legend}>
        {t(
          "Vòng xanh: đã cắm. TX RX ↔ RX REM · TX REM ↔ PSU REM1 · REM2 ↔ thoại xa.",
          "Blue ring: connected. TX RX ↔ RX REM · TX REM ↔ PSU REM1 · REM2 ↔ remote line.",
        )}
      </div>
    </section>
  );
}

type Node = {
  id: string;
  title: string;
  value: string;
  page: number;
  active: boolean;
  group: "tx" | "rx" | "psu" | "system";
  standby?: boolean;
  lit?: boolean;
};
function txInputReady(state: PanelProps["state"], view: PanelProps["view"]) {
  // Once keyed, the engine resolves Auto and checks the actual PTT origin.
  if (view.keyed) return view.txAudio;
  const { connections: c, values: a } = state;
  const line = c.rem && c.rem2 && !a.txService && a.keySource !== "Mic" && a.keySource !== "Repeater";
  const voip = view.txNet && view.rtp && !a.txService;
  const ipTrx = c.link && view.sq && view.signal && !a.forceMute;
  switch (a.audioSource) {
    case "Mic": return c.mic;
    case "Line": return line;
    case "VoIP": return voip;
    case "IpTRx": return ipTrx;
    case "Modgen": return view.tx;
    case "Auto":
      return (c.mic && String(a.keySource).includes("Mic")) || line || voip ||
        (a.keySource === "Repeater" && !a.txService && ipTrx);
    default: return false;
  }
}

export function Diagram({
  state,
  view: v,
  send,
  lang,
  open,
}: PanelProps & { open: (panel: Panel) => void }) {
  const [selected, pick] = useState("pa");
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const c = state.connections,
    a = state.values;
  const on = (b: boolean) => (b ? "ON" : "OFF");
  const rows: Node[][] = [
    [
      {
        id: "rxAnt",
        title: a.sharedAntenna
          ? t("Anten chung", "Shared antenna")
          : t("Anten thu", "RX antenna"),
        value: "50 Ω",
        page: 42,
        active: c.rxAnt && (!a.sharedAntenna || (c.txAnt && !v.keyed)),
        group: "rx",
      },
      {
        id: "rxRf",
        title: "RX RF / DSP",
        value: `${v.measuredRssi} dBµV · ${a.sn} dB`,
        page: 226,
        active: v.rx,
        group: "rx",
        standby: v.rxStandby,
      },
      {
        id: "sq",
        title: "Squelch",
        value: v.sq ? "OPEN" : "CLOSED",
        page: 206,
        active: v.rx,
        group: "rx",
        lit: v.sq,
      },
      {
        id: "audio",
        title: "AF / Line / VoIP",
        value: v.audio ? "AUDIO" : "MUTE",
        page: 205,
        active: v.rx,
        group: "rx",
        lit: v.audio,
      },
    ],
    [
      {
        id: "mic",
        title: "Mic / Line / VoIP",
        value: String(a.audioSource),
        page: 177,
        active: txInputReady(state, v),
        group: "tx",
      },
      {
        id: "modulator",
        title: "TX MOD",
        value: v.keyed ? "PTT" : "AM",
        page: 224,
        active: v.tx,
        group: "tx",
        standby: v.txStandby,
        lit: v.keyed,
      },
      {
        id: "pa",
        title: "PA",
        value: `${v.watts.toFixed(1)} W`,
        page: 223,
        active: v.tx,
        group: "tx",
        standby: v.txStandby,
        lit: v.keyed,
      },
      {
        id: "txAnt",
        title: t("Anten phát", "TX antenna"),
        value: `SWR ${v.swr.toFixed(1)}:1`,
        page: 32,
        active: c.txAnt,
        group: "tx",
        lit: v.keyed,
      },
    ],
    [
      {
        id: "power",
        title: "AC / DC",
        value: `AC ${on(c.ac)} · DC ${on(c.dc)}`,
        page: 49,
        active: c.ac || c.dc,
        group: "psu",
      },
      {
        id: "psu",
        title: String(a.psuModel),
        value: `${v.txSource} · ${v.volts.toFixed(1)} V`,
        page: 47,
        active: v.psu,
        group: "psu",
      },
      {
        id: "tx",
        title: "TA-7650",
        value: on(v.tx),
        page: 33,
        active: v.tx,
        group: "tx",
      },
      {
        id: "rx",
        title: "RA-7203",
        value: `${t("Nguồn riêng", "Independent")} · ${v.rxSource}`,
        page: 17,
        active: v.rx,
        group: "rx",
      },
    ],
    [
      {
        id: "lan",
        title: "LAN 1 / LAN 2",
        value: `${on(v.lan1)} / ${on(v.lan2)}`,
        page: 108,
        active: v.lan1 || v.lan2,
        group: "system",
      },
      {
        id: "rcms",
        title: "RCMS / MDT",
        value: `${on(v.rcms)} / ${on(v.mdt)}`,
        page: 151,
        active: v.rcms || v.mdt,
        group: "system",
      },
      {
        id: "sip",
        title: "SIP / RTP",
        value: v.sip.toUpperCase(),
        page: 90,
        active: v.sip === "connected",
        group: "system",
      },
      {
        id: "rrc",
        title: "RRC / VCS",
        value: `ED-137 · REC ${on(v.recorder)}`,
        page: 145,
        active: v.sip === "connected",
        group: "system",
      },
    ],
    [
      {
        id: "bite",
        title: "BITE",
        value: `AL · ${v.alarms.length}`,
        page: 221,
        active: v.tx || v.rx,
        group: "system",
      },
      {
        id: "alarm",
        title: "AL / RCMS",
        value: `LED · ${on(v.alarms.some((x) => x.severity === "alarm"))}`,
        page: 30,
        active: v.rx || v.tx,
        group: "system",
      },
      {
        id: "gpio",
        title: "Alarm / Select",
        value: `${on(c.alarm)} / ${on(c.select)}`,
        page: 85,
        active: c.alarm && c.select && c.aux,
        group: "system",
      },
      {
        id: "backup",
        title: "Main / Standby",
        value: v.backup ? "STBY" : a.backupEnabled ? "MAIN" : "NORM",
        page: 175,
        active: !!a.backupEnabled,
        group: "system",
        lit: v.backup,
      },
    ],
  ];
  const block = rows.flat().find((n) => n.id === selected) ?? rows[0][0];
  const alarms = (b: Node) =>
    v.alarms.filter(
      (x) => x.unit === b.group || b.id === "bite" || b.id === "alarm",
    );
  const freq = frequency(Number(a[block.group + "Frequency"]));
  return (
    <section
      aria-label={t("Sơ đồ khối VHF", "VHF block diagram")}
      className={css.diagram}
    >
      <div className={css.flow}>
        {rows.map((row) => (
          <div className={css.row} key={row[0].id}>
            {row.map((n, i) => {
              const fault = alarms(n).some(
                (x) =>
                  x.id === n.id ||
                  x.module.toLowerCase().includes(n.id.toLowerCase()) ||
                  ["bite", "alarm", "tx", "rx", "psu"].includes(n.id),
              );
              return (
                <button
                  key={n.id}
                  type="button"
                  aria-pressed={n.id === selected}
                  data-state={
                    fault
                      ? "alarm"
                      : !n.active
                        ? "off"
                        : n.standby
                          ? "standby"
                          : n.lit
                            ? "live"
                            : "normal"
                  }
                  data-line={
                    i === 0 ||
                    n.id === "rx" ||
                    n.id === "sip" ||
                    n.id === "gpio"
                      ? "none"
                      : !row[i - 1].active || !n.active
                        ? "lost"
                        : "path"
                  }
                  onClick={() => {
                    pick(n.id);
                    send({ type: "inspect", source: "diagram", key: n.id });
                  }}
                >
                  <strong>{n.title}</strong>{" "}
                  <span>{n.standby ? "STBY" : n.value}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <aside className={css.detail} aria-live="polite">
        <h2>{block.title}</h2>
        <b>
          {block.value} · {on(block.active)}
        </b>
        {freq && (
          <p>
            {(Number(a[block.group + "Frequency"]) / 1000).toFixed(3)} MHz ·{" "}
            {freq.bandwidth} kHz
            <br />
            {t("Sóng mang", "Carrier")}: {(freq.hz / 1e6).toFixed(5)} MHz
          </p>
        )}
        <p>
          {block.group === "tx"
            ? `${a.txPower} dBm · ${v.watts.toFixed(1)} W · SWR ${v.swr.toFixed(1)}`
            : block.group === "rx"
              ? `SQ ${a.sqMode} · ${a.rssiThreshold} dBµV · ${a.snThreshold} dB`
              : block.group === "psu"
                ? `${v.volts.toFixed(1)} V · ${v.txSource}`
                : `SNMP ${on(v.snmp)} · TCP ${on(v.tcp)} · SIP ${v.sip} · RTP ${on(v.rtp)} · REC ${on(v.recorder)}`}
        </p>
        <div>
          {alarms(block).map((x) => (
            <p key={x.id} className={css.alarm}>
              {x.module} · {x.title}
            </p>
          ))}
        </div>
        <small>Jotron 1300848 Rev. 21 · PDF {block.page}</small>
        <div>
          {(["rack", "rear", "rcms", "rrc"] as const).map((id, i) => (
            <button key={id} type="button" onClick={() => open(id)}>
              {
                [
                  t("Đến mặt máy", "Open rack"),
                  t("Kiểm tra cáp", "Check wiring"),
                  "RCMS / MDT",
                  "RRC / VCS",
                ][i]
              }
            </button>
          ))}
        </div>
      </aside>
    </section>
  );
}
