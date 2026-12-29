import { useId, useState } from "react";
import { frequency, levels, params, validValue, type Param, type Unit, type Value } from "./engine";
import type { PanelProps } from "./panel";
import { channel, mhz, words, type Lang } from "./RemoteReadouts";
import s from "./Remote.module.css";

type Source = "rcms" | "mdt" | "rrc";
type SettingProps = Pick<PanelProps, "send" | "lang"> & {
  source: Source;
  param: Param;
  value: Value;
  stored: Value;
  lock?: string;
};

const names: Record<string, string> = {
  Frequency: "Tần số",
  Headset: "Tai nghe",
  Intensity: "Độ sáng",
  "Operation mode: Main": "Chế độ máy chính",
  Modulation: "Điều chế",
  Alarm: "Ép báo động",
  Standby: "Chờ",
  "External control": "Điều khiển ngoài",
  "Single channel mode": "Chế độ đơn kênh",
  "Service mode": "Chế độ bảo dưỡng",
  "Calibrate / Ref oscillator": "Hiệu chỉnh dao động chuẩn",
  Preset: "Cấu hình đặt trước",
  Language: "Ngôn ngữ",
  "Alarm pin pull-up": "Kéo lên chân báo động",
  "Select polarity": "Cực tính chọn máy",
  "Alarm on AC fail": "Báo động mất AC",
  "Secure mode": "Chế độ bảo mật",
  "Low power level": "Mức công suất thấp",
  "Force low power": "Ép công suất thấp",
  "AM / Output power": "AM / Công suất ra",
  "AM / Modulation": "AM / Độ sâu điều chế",
  "Audio / Input source": "Nguồn âm thanh",
  "Audio / Mic sensitivity": "Độ nhạy micro",
  "Audio / Line sensitivity": "Độ nhạy đường dây",
  "Audio / Line mute (dBm)": "Ngưỡng tắt tiếng đường dây (dBm)",
  "Monitor / Headphone": "Giám sát tai nghe",
  "Monitor / Line": "Giám sát đường dây",
  "Monitor / VoIP": "Giám sát VoIP",
  "Audio / Monitor level": "Mức giám sát",
  "Audio / Modgen frequency": "Tần số bộ tạo điều chế",
  "Audio / Line to head": "Đường dây sang tai nghe",
  "Audio / Mic bias": "Phân cực micro",
  "Keying / Source": "Nguồn kích phát",
  "Keying / TX timeout": "Giới hạn phát",
  "Keying / RF delay": "Trễ RF",
  "Repeater / Delayed key": "Trễ nhả kích phát",
  "Keying / Loop bias": "Phân cực vòng",
  "Keying / Priority": "Ưu tiên kích phát",
  "Monitor / Sidetone": "Mức nghe lại giọng phát",
  "Jitter buffer (0 adaptive)": "Bộ đệm jitter (0 tự động)",
  "LAN 1 enabled": "Bật LAN 1",
  "LAN 2 enabled": "Bật LAN 2",
  "SIP enabled": "Bật SIP",
  "Max SIP connections": "Số kết nối SIP tối đa",
  "Recorder stream": "Luồng ghi âm",
  Squelch: "Khóa nhiễu",
  Speaker: "Loa",
  "Force mute": "Ép tắt tiếng",
  "Squelch / Setup": "Chế độ khóa nhiễu",
  "S/N SQ level": "Ngưỡng S/N",
  "RSSI SQ level": "Ngưỡng RSSI",
  "Audio / Speaker": "Ngõ ra loa",
  "Audio / Headphone": "Ngõ ra tai nghe",
  "Audio / Line out": "Ngõ ra đường dây",
  "Audio / VoIP": "Ngõ ra VoIP",
  "Audio / Line level": "Mức đường dây",
  "Audio / Line volume": "Âm lượng đường dây",
  "Audio / VoIP volume": "Âm lượng VoIP",
  "Mute on transmit": "Tắt tiếng khi phát",
  "Mute mode": "Chế độ tắt tiếng",
  "Audio mute level (dB)": "Mức giảm âm (dB)",
  "Audio mute delay": "Độ trễ tắt tiếng",
  "SqOut output": "Ngõ ra SqOut",
  "RxBusy output": "Ngõ ra RxBusy",
  "Calibrate / RSSI reading": "Hiệu chỉnh RSSI",
  "SNMP trap interval": "Chu kỳ trap SNMP",
  "VoIP protocol": "Giao thức VoIP",
  "LAN / Netmask": "Mặt nạ mạng LAN 1",
  "LAN / Netmask 2": "Mặt nạ mạng LAN 2",
  "LAN / Address": "Địa chỉ LAN 1",
  "LAN / Address 2": "Địa chỉ LAN 2",
  "LAN / Default gateway": "Cổng mặc định",
  "LAN / SNMP port": "Cổng SNMP",
  "LAN / TCP port": "Cổng TCP",
  "RTP / In IP": "RTP / IP vào",
  "RTP / Out IP": "RTP / IP ra",
  "RTP / In port": "RTP / Cổng vào",
  "RTP / Out port": "RTP / Cổng ra",
  "RTP / Frame size": "RTP / Độ dài khung",
  "RTP / Sync source": "RTP / Nguồn đồng bộ",
  "Location / Number": "Số tủ",
  "Location / Row": "Hàng",
  "Location / Column": "Cột",
  "RS485 / Address": "RS485 / Địa chỉ",
  "RS485 / Bitrate": "RS485 / Tốc độ",
  "RS232 / Bitrate": "RS232 / Tốc độ",
  "RS232 / Protocol": "RS232 / Giao thức",
  "RS485 / Protocol": "RS485 / Giao thức",
};
export function security(value: Value, lang: Lang) {
  const t = words(lang);
  const block = t("Block", "Chặn");
  return [
    t("Disabled", "Tắt"),
    `${block} SNMPv1 / TCP / HTTP`,
    `${block} SNMPv1`,
    `${block} SNMPv1 / TCP / HTTP · ${t("SIP auth required", "Yêu cầu xác thực SIP")}`,
  ][Number(value)];
}
export function label(p: Param, lang: Lang) {
  return lang === "vi" ? (names[p.label] ?? p.label) : p.label;
}
export function display(value: Value, p: Param, lang: Lang) {
  if (p.key.endsWith("Frequency")) return mhz(value);
  if (typeof value === "boolean") return words(lang)(value ? "On" : "Off", value ? "Bật" : "Tắt");
  if (p.key === "secure" || p.key === "rxSecure") return security(value, lang);
  return String(value);
}

/** Per-field save: no hidden batch, optimistic commit or write to a second unit. */
export function Setting({ source, param: p, lang, value, stored, send, lock }: SettingProps) {
  const t = words(lang);
  const id = useId();
  const freq = p.key.endsWith("Frequency");
  const numeric = typeof p.default === "number";
  const initial = freq ? mhz(value) : String(value);
  const [raw, setRaw] = useState(initial);
  const options = p.options ?? (typeof p.default === "boolean" ? [false, true] : undefined);
  const [whole, fraction = ""] = raw.split(/[.,]/);
  const converted = !freq
    ? Number(raw)
    : /^\d{3}([.,]\d{1,3})?$/.test(raw)
      ? Number(whole + fraction.padEnd(3, "0"))
      : NaN;
  const next = options ? options.find((item) => String(item) === raw) : numeric ? converted : raw;
  const valid = raw.trim() !== "" && validValue(p, next);
  const unit = p.unit;
  const scale = freq ? 1000 : 1;
  const suffix = freq ? "MHz" : p.suffix;
  const name = label(p, lang);
  const range =
    p.min != null && p.max != null
      ? `${p.min / scale}–${p.max / scale} ${suffix} · ${t("Step", "Bước")} ${(p.step ?? 1) / scale}`
      : "";
  return (
    <div className={s.setting}>
      <label htmlFor={id}>
        {name}
        {suffix && ` (${suffix})`}
      </label>
      <div className={s.fields}>
        {options ? (
          <select
            id={id}
            value={raw}
            disabled={!!lock || options.length === 1}
            onChange={(e) => setRaw(e.target.value)}
          >
            {options.map((o) => (
              <option key={String(o)} value={String(o)}>
                {display(o, p, lang)}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            value={raw}
            type={numeric && !freq ? "number" : "text"}
            inputMode={numeric ? "decimal" : "text"}
            min={p.min}
            max={p.max}
            step={p.step}
            disabled={!!lock}
            aria-invalid={!valid}
            aria-describedby={`${id}-hint`}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setRaw(e.target.value)}
          />
        )}
        <button
          type="button"
          aria-label={`${t("Save", "Lưu")} · ${name}`}
          disabled={!!lock || !valid || next === value}
          onClick={() => {
            if (!lock && valid && unit !== "system")
              send({ source, type: "set", unit, key: p.key, value: next });
          }}
        >
          {t("Save", "Lưu")}
        </button>
        {raw !== initial && (
          <button type="button" onClick={() => setRaw(initial)}>
            {t("Clear changes", "Hủy sửa")}
          </button>
        )}
      </div>
      <small id={`${id}-hint`}>
        {range && `${range} · `}PDF {p.page}
        {p.fidelity === "stored-only" && <b> · {t("Stored only", "Chỉ lưu")}</b>}
        {p.fidelity === "training-model" && ` · ${t("Training", "Huấn luyện")}`}
        {lock && ` · ${lock}`}
      </small>
      {(!valid || value !== stored || raw !== initial) && (
        <small>
          {t("Running", "Đang dùng")}: {display(value, p, lang)} · {t("Stored", "Đã lưu")}:{" "}
          {display(stored, p, lang)}
        </small>
      )}
      {!valid && (
        <small role="alert">
          {freq
            ? t("Invalid channel designator", "Ký hiệu tần số không hợp lệ")
            : t("Invalid value", "Giá trị không hợp lệ")}
        </small>
      )}
    </div>
  );
}

type ChannelProps = Pick<SettingProps, "send" | "lang" | "source"> & {
  unit?: Unit;
  channels: PanelProps["state"]["channels"];
  disabled?: boolean;
  start?: number;
  canStore?: boolean;
};
export function Channels({
  channels,
  unit,
  source,
  send,
  lang,
  disabled,
  canStore = false,
  start = 1,
}: ChannelProps) {
  const [selected, select] = useState(start);
  const t = words(lang);
  const rows = channels.tx.map((tx, i) => {
    const rx = channels.rx[i];
    const values = unit ? [channels[unit][i]] : [tx, rx];
    const empty = values.some((n) => !frequency(n));
    return { empty, text: `${channel(i + 1)} · ${[...new Set(values)].map(mhz).join(" / ")}` };
  });
  return (
    <div className={s.fields}>
      <select
        value={selected}
        disabled={disabled && !canStore}
        aria-label={t("Channel", "Kênh")}
        onChange={(e) => select(Number(e.target.value))}
      >
        {rows.map(({ empty, text }, i) => (
          <option key={i} value={i + 1} disabled={empty && !canStore}>
            {text}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={disabled || rows[selected - 1]?.empty !== false}
        onClick={() => send({ source, type: "recall", value: selected, ...(unit ? { unit } : {}) })}
      >
        {t("Recall", "Gọi kênh")}
      </button>
      {source !== "rrc" && unit && (
        <button
          type="button"
          disabled={!canStore}
          onClick={() => send({ source, type: "store", unit, value: selected })}
        >
          {t("Store channel", "Lưu kênh")}
        </button>
      )}
    </div>
  );
}

type EditorProps = Pick<SettingProps, "send" | "lang" | "source" | "lock"> &
  Pick<PanelProps["state"], "values" | "stored" | "allowed"> & { unit: Unit };
export function fieldLock(
  { values, unit, lang, lock, allowed }: Omit<EditorProps, "source" | "stored" | "send">,
  p: Param,
) {
  if (lock) return lock;
  if (allowed && !allowed.includes(p.key)) return words(lang)("Exercise lock", "Khóa theo bài");
  if (levels.indexOf(String(values[unit + "Level"])) < p.level) return levels[p.level];
}
export function Editor(props: EditorProps) {
  const { unit, values, stored, lang, send, source } = props;
  const t = words(lang);
  const [current, choose] = useState("Local");
  const catalog = params.filter((p) => p.unit === unit && p.group !== "Access" && p.key !== unit + "Service");
  const groups = [...new Set(catalog.map((p) => p.group))];
  const translations: Record<string, string> = {
    Local: "Mặt máy",
    "Radio control": "Điều khiển",
    "TX config": "Cấu hình TX",
    "RX config": "Cấu hình RX",
    "Interface config": "Giao tiếp",
  };
  const group = groups.includes(current) ? current : groups[0];
  return (
    <>
      <div className={s.tabs}>
        {groups.map((g) => (
          <button type="button" key={g} aria-pressed={g === group} onClick={() => choose(g)}>
            {t(g, translations[g] ?? g)}
          </button>
        ))}
      </div>
      <div className={s.editor}>
        {catalog
          .filter((p) => p.group === group)
          .map((p) => {
            const lock = fieldLock(props, p);
            return (
              <Setting
                key={`${p.key}:${values[p.key]}:${lock ?? ""}`}
                param={p}
                value={values[p.key]}
                stored={stored[p.key]}
                lock={lock}
                lang={lang}
                send={send}
                source={source}
              />
            );
          })}
      </div>
    </>
  );
}
