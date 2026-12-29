import { useState } from "react";
import {
  params,
  validValue,
  transition,
  type Unit,
  type Param,
  type Value,
  type Command,
} from "./engine";
import { fieldLock, display, label } from "./RemoteEditor";
import { mhz, words } from "./RemoteReadouts";
import type { PanelProps } from "./panel";
import s from "./Remote.module.css";

type Props = PanelProps & {
  source: "mdt" | "rcms";
  device: Unit;
  lock?: string;
};
function section(p: Param) {
  if (/Snmp|Trap/.test(p.key)) return "snmp";
  if (/^(RTP|VoIP|SIP|Max SIP|Jitter|Recorder)/.test(p.label)) return "voip";
  if (/^(Alarm on|Alarm pin)/.test(p.label)) return "control";
  if (p.group === "Interface config") return "interface";
  if (/^(AM \/|Calibrate|Low power|Force low)/.test(p.label)) return "rf";
  if (p.label.startsWith("Monitor /")) return "monitor";
  return "control";
}
function group(p: Param) {
  if (/^(Squelch|RSSI SQ|S\/N SQ)/.test(p.label)) return "Squelch";
  if (/^Alarm/.test(p.label)) return "Alarm Config";
  return p.label.includes(" / ")
    ? p.label.split(" / ")[0]
    : p.group === "Interface config"
      ? "Interface"
      : "Control";
}
type Edit = { raw: string; base: Value };
function parse(p: Param, raw: string) {
  if (p.key.endsWith("Frequency")) {
    if (!/^\d{3}([.,]\d{1,3})?$/.test(raw)) return undefined;
    const [a, b = ""] = raw.split(/[.,]/);
    return Number(a + b.padEnd(3, "0"));
  }
  if (p.options) return p.options.find((o) => String(o) === raw);
  if (typeof p.default === "boolean") return raw === "true";
  if (typeof p.default === "number")
    return raw.trim() ? Number(raw) : undefined;
  return raw;
}
const sections = ["control", "rf", "monitor", "interface", "snmp", "voip"];
export function useDeviceEdits(props: Props) {
  const { lang, state, source, device: unit, lock, send } = props;
  const [draft, put] = useState<Record<string, Edit>>({});
  const [message, report] = useState("");
  const t = words(lang);
  const catalog = params.filter(
    (p) =>
      p.unit === unit && p.group !== "Access" && p.key !== unit + "Service",
  );
  const changes = catalog.filter((p) => draft[p.key]);
  const reason = (p: Param) =>
    fieldLock(
      { values: state.values, allowed: state.allowed, lang, unit, lock },
      p,
    );
  const presetConflict =
    changes.length > 1 && changes.some((p) => p.key.endsWith("Preset"));
  const blocked =
    presetConflict ||
    changes.some(
      (p) =>
        reason(p) ||
        state.values[p.key] !== draft[p.key].base ||
        !validValue(p, parse(p, draft[p.key].raw)),
    );
  function clear() {
    put({});
    report("");
  }
  function save() {
    if (blocked || !changes.length) return;
    const commands: Command[] = [];
    let trial = state;
    for (const p of changes) {
      const command: Command = {
        source,
        type: "set",
        unit,
        key: p.key,
        value: parse(p, draft[p.key].raw),
      };
      trial = transition(trial, command);
      const event = trial.events.at(-1);
      if (!event?.accepted) {
        report(
          `${label(p, lang)} · ${event?.reason ?? t("Rejected", "Từ chối")}`,
        );
        return;
      }
      commands.push(command);
    }
    commands.forEach(send);
    put({});
    report(t("Saved", "Đã lưu"));
  }
  const toolbar = (
    <div className={s.tools}>
      <button
        type="button"
        onClick={() => {
          clear();
          report(
            `${t("Refreshed", "Đã đọc lại")} · ${Math.floor(state.now / 1000)} s`,
          );
        }}
      >
        {t("Refresh", "Đọc lại")}
      </button>
      <button type="button" disabled={!changes.length} onClick={clear}>
        {t("Clear changes", "Hủy sửa")}
      </button>
      <button
        type="button"
        onClick={save}
        disabled={!changes.length || blocked}
      >
        {t("Save", "Lưu")}
      </button>
      <span role="status">
        {message ||
          (presetConflict
            ? t("Save preset separately", "Lưu riêng cấu hình đặt trước")
            : blocked
              ? t("Check changes", "Kiểm tra thay đổi")
              : changes.length
                ? `${changes.length} ${t("pending", "chưa lưu")}`
                : "")}
      </span>
    </div>
  );
  const groupLabels: Record<string, string> = {
    Control: "Điều khiển",
    "Alarm Config": "Báo động",
    Squelch: "Khóa nhiễu",
    Audio: "Âm thanh",
    Keying: "Điều khiển phát",
    Monitor: "Giám sát",
    Location: "Vị trí",
    Interface: "Giao tiếp",
    Repeater: "Tiếp sóng",
    Calibrate: "Hiệu chỉnh",
  };
  function fields(tab: string) {
    const items = catalog.filter((p) => section(p) === tab);
    return (
      <div className={s.sections}>
        {[...new Set(items.map(group))].map((g) => (
          <fieldset key={g}>
            <legend>{t(g, groupLabels[g] ?? g)}</legend>
            {items
              .filter((p) => group(p) === g)
              .map((p) => {
                const v = state.values[p.key],
                  edit = draft[p.key],
                  freq = p.key.endsWith("Frequency");
                const suffix = freq ? "MHz" : p.suffix;
                const raw = edit?.raw ?? (freq ? mhz(v) : String(v));
                const name = label(p, lang) + (suffix ? ` (${suffix})` : "");
                const invalid = !!edit && !validValue(p, parse(p, raw));
                const locked = reason(p);
                const stale = !!edit && edit.base !== v;
                const change = (text: string) => {
                  const next = { ...draft };
                  if (parse(p, text) === v && !freq) delete next[p.key];
                  else if (freq && text === mhz(v)) delete next[p.key];
                  else next[p.key] = { raw: text, base: v };
                  put(next);
                  report("");
                };
                const attrs = {
                  "aria-label": name,
                  "aria-invalid": invalid || stale,
                  disabled: !!locked || p.options?.length === 1,
                };
                return (
                  <label
                    key={p.key}
                    data-dirty={!!edit}
                    title={`${name} · PDF ${p.page}${locked ? " · " + locked : ""}${p.fidelity === "stored-only" ? " · " + t("Stored only", "Chỉ lưu") : ""}`}
                  >
                    <span>{name.replace(/^.+? \/ /, "")}</span>
                    {p.options ? (
                      <select
                        {...attrs}
                        value={raw}
                        onChange={(e) => change(e.target.value)}
                      >
                        {p.options.map((o) => (
                          <option key={String(o)} value={String(o)}>
                            {display(o, p, lang)}
                          </option>
                        ))}
                      </select>
                    ) : typeof p.default === "boolean" ? (
                      <input
                        {...attrs}
                        type="checkbox"
                        checked={raw === "true"}
                        onChange={(e) => change(String(e.target.checked))}
                      />
                    ) : (
                      <input
                        {...attrs}
                        value={raw}
                        type={
                          typeof v === "number" && !freq ? "number" : "text"
                        }
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        inputMode={typeof v === "number" ? "decimal" : "text"}
                        onChange={(e) => change(e.target.value)}
                      />
                    )}
                    {(invalid || stale) && (
                      <small role="alert">
                        {stale
                          ? t("Refresh required", "Cần đọc lại")
                          : t("Invalid value", "Giá trị không hợp lệ")}
                      </small>
                    )}
                  </label>
                );
              })}
          </fieldset>
        ))}
      </div>
    );
  }
  return {
    toolbar,
    fields,
    sections: sections.filter((k) => catalog.some((p) => section(p) === k)),
    dirty: !!changes.length,
  };
}
