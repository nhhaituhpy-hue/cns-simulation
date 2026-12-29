import { Cords } from "./Cords";
import { useRef, useState } from "react";
import { SupplyRear, Socket, supplyPorts } from "./SupplyRear";
import { attached, ends, type End } from "./cables";
import type { PanelProps } from "./panel";
import css from "./rear.module.css";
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

type Lead = {
  id: string;
  key: string;
  name: string;
  end?: End;
  plugged: boolean;
  locked: boolean;
  contact: Contact;
};
function leads(state: PanelProps["state"]) {
  const list: Lead[] = [];
  function add(unit: string, port: Contact) {
    const key = port[0] || (state.values.sharedAntenna ? "rxAnt" : "");
    const end = unit.toLowerCase() as End;
    const name = `${unit} ${port[1]}`;
    list.push({
      id: `${unit}-${key || "unused"}`,
      key,
      name,
      contact: port,
      end: ends(state, key).includes(end) ? end : undefined,
      plugged: attached(state, key, end),
      locked: !key || (!!state.allowed && !state.allowed.includes(key)),
    });
  }
  for (const [key, label, page, pins] of supplyPorts)
    add("PSU", [key, label, "psu", page, pins]);
  for (const { unit, ports, side } of wiring)
    for (const port of [...ports, ...side]) add(unit, port);
  return list;
}
function Jack({ kind, plugged }: { kind: string; plugged: boolean }) {
  if (kind === "rj" || kind === "ac" || kind === "dc")
    return <Socket port={kind === "rj" ? "rem" : kind} connected={plugged} />;
  return <span aria-hidden="true" className={css.coax} />;
}
export function Rear({
  state,
  send,
  lang,
  practice = false,
}: PanelProps & { practice?: boolean }) {
  const vi = lang === "vi";
  const t = (v: string, e: string) => (vi ? v : e);
  const viewport = useRef<HTMLDivElement>(null);
  const all = leads(state);
  const loose = all.filter((p) => !p.plugged && !p.locked);
  const [selected, pick] = useState("");
  const [focus, inspect] = useState("");
  const [warning, notice] = useState("");
  const hand = loose.find((p) => p.id === selected);
  const active = all.find((p) => p.id === focus);
  function tag(p: Lead) {
    if (!practice) return p.name;
    const sleeve =
      p.key === "rem"
        ? t("Xanh", "Blue")
        : p.key === "link"
          ? t("Cam", "Orange")
          : t("Xám", "Grey");
    return sleeve + " · " + (p.end === "tx" ? "B" : "A");
  }
  function selectPlug(p: Lead) {
    pick(hand?.id === p.id ? "" : p.id);
    notice("");
    inspect(practice ? "" : p.id);
  }
  function operate(p: Lead) {
    inspect(p.id);
    notice("");
    if (p.locked) {
      notice(
        p.key
          ? t("Giắc bị khóa trong bài.", "Locked for this exercise.")
          : t("TST dùng hai anten riêng.", "TST uses separate antennas."),
      );
      return;
    }
    // The two straight-through RJ45 ends of a fully loose cord are interchangeable.
    if (
      hand &&
      hand.id !== p.id &&
      !(hand.key === p.key && !p.plugged && ["rem", "link"].includes(p.key))
    ) {
      notice(t("Đầu cáp không khớp.", "Wrong cable end."));
      return;
    }
    if (!p.plugged && !hand) {
      notice(t("Chọn đầu cáp rời trước.", "Select a loose plug first."));
      return;
    }
    send({
      type: "connect",
      source: "rear",
      key: p.key,
      value: !p.plugged,
      ...(p.end ? { end: p.end } : {}),
    });
    pick("");
  }
  const radio = (index: number) => {
    const { unit, model, ports, side } = wiring[index];
    const tx = unit === "TX";
    return (
      <section
        className={tx ? css.tx : css.rx}
        data-unit={unit}
        aria-label={model}
      >
        <div className={css.casting}>
          <strong className={css.model}>{model}</strong>
          <span className={css.earth} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <circle cx="12" cy="12" r="11" />
              <path d="M12 4v8M5 12h14M7 15h10M10 18h4" />
            </svg>
          </span>
          {tx && (
            <div className={css.fan} aria-hidden="true">
              <span />
            </div>
          )}
          {[...ports, ...side].map(([base, label, kind], i) => {
            const p = all.find((c) => c.name === unit + " " + label)!;
            const legend =
              base === "txDc" ? (
                "28 VDC/9A"
              ) : base === "rxDc" ? (
                <>
                  28 VDC
                  <br />
                  300 mA
                </>
              ) : base === "rxAc" ? (
                <>
                  115/230 VAC
                  <br />
                  50-60Hz 100/50 mA
                </>
              ) : base === "rxAnt" ? (
                ""
              ) : (
                label
              );
            return (
              <button
                key={label}
                type="button"
                aria-label={p.name}
                aria-pressed={p.key ? p.plugged : undefined}
                aria-disabled={p.locked}
                data-socket={p.key}
                data-kind={kind}
                data-pos={i}
                onFocus={() => inspect(p.id)}
                onClick={() => operate(p)}
              >
                <Jack kind={kind} plugged={p.plugged} />
                <span className={css.legend}>{legend}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };
  return (
    <section
      className={css.rear}
      aria-label={t("Đấu nối VHF", "VHF wiring")}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          pick("");
          notice("");
        }
      }}
    >
      <div className={css.views}>
        {[
          ["PSU", String(state.values.psuModel)],
          ["TX", "TA-7650"],
          ["RX", "RA-7203"],
        ].map(([id, name]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              const v = viewport.current,
                el = v?.querySelector(`[data-unit="${id}"]`);
              if (v && el)
                v.scrollLeft +=
                  el.getBoundingClientRect().left -
                  v.getBoundingClientRect().left -
                  6 +
                  (id === "TX"
                    ? Math.max(
                        0,
                        el.getBoundingClientRect().width - v.clientWidth + 8,
                      )
                    : 0);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className={css.viewport} ref={viewport}>
        <div className={css.chassis}>
          <SupplyRear
            state={state}
            send={send}
            lang={lang}
            handlePort={(key) =>
              operate(all.find((c) => c.id === "PSU-" + key)!)
            }
            probe={([key]) => inspect("PSU-" + key)}
          />
          {radio(0)}
          {radio(1)}
          <Cords
            state={state}
            held={hand?.key}
            take={(key) => {
              const plug = loose.find((p) => p.key === key);
              if (plug) selectPlug(plug);
            }}
          />
        </div>
      </div>
      {loose.length > 0 && (
        <div className={css.tray}>
          {loose.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-label={`${t("Đầu cáp rời", "Loose plug")} · ${tag(p)}`}
              aria-pressed={hand?.id === p.id}
              onClick={() => selectPlug(p)}
            >
              <span aria-hidden="true" className={css.plug} data-wire={p.key} />
              {tag(p)}
            </button>
          ))}
        </div>
      )}
      <div className={css.probe} aria-live="polite">
        {warning ||
          (!practice && active && (
            <>
              <b>
                {active.name} ·{" "}
                {active.plugged
                  ? t("Đã cắm", "Connected")
                  : t("Đã rút", "Disconnected")}
              </b>{" "}
              {active.contact[4]} · PDF {active.contact[3]}
            </>
          ))}
      </div>
      {!practice && (
        <div className={css.patch}>
          {patch.map(([key, label, , page, pins]) => (
            <button
              type="button"
              key={key}
              disabled={!!state.allowed && !state.allowed.includes(key)}
              aria-label={"TST " + label}
              aria-pressed={state.connections[key]}
              title={`${pins} · PDF ${page}`}
              onClick={() => {
                if (hand) {
                  notice(t("Đầu cáp không khớp.", "Wrong cable end."));
                  return;
                }
                send({
                  type: "connect",
                  source: "rear",
                  key,
                  value: !state.connections[key],
                });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
