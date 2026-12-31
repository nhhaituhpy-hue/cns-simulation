import { frequency, type Value, type Alarm, type State } from "./engine";
import type { PanelProps } from "./panel";

export type Lang = PanelProps["lang"];
export function words(lang: Lang) {
  return (en: string, vi: string) => (lang === "vi" ? vi : en);
}
export const clock = (ms: number) =>
  [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export const channel = (n: number) => `CH ${String(n).padStart(2, "0")}`;
export const mhz = (value: Value) => (Number(value) > 0 ? (Number(value) / 1000).toFixed(3) : "—");

export function Tuning({ khz, channels, lang }: { khz: Value; channels: number[]; lang: Lang }) {
  const carrier = frequency(Number(khz));
  const index = channels.indexOf(Number(khz));
  return (
    <div>
      <strong>{mhz(khz)}</strong> <span>{index < 0 ? "VFO" : channel(index + 1)}</span>
      <div>
        {words(lang)("Carrier", "Sóng mang")}{" "}
        {carrier ? `${(carrier.hz / 1e6).toFixed(6)} MHz · ${carrier.bandwidth} kHz` : "—"}
      </div>
    </div>
  );
}

type StatsProps = Pick<State, "now" | "history"> & { lang: Lang };
function summarize({ now, history }: StatsProps, unit: Alarm["unit"]) {
  const active = new Set<string>();
  let start = 0,
    down = 0,
    incidents = 0,
    alerts = 0;
  for (const { at, alarm, status } of history) {
    if (alarm.unit !== unit || status === "ack") continue;
    if (alarm.severity === "alert") {
      if (status === "active") alerts++;
    } else if (status === "active") {
      if (!active.size) start = Math.max(0, at);
      incidents++;
      active.add(alarm.id);
    } else if (active.delete(alarm.id) && !active.size) {
      down += at - start;
    }
  }
  if (active.size) down += now - start;
  return { down, incidents, alerts };
}

export function Stats(props: StatsProps) {
  const t = words(props.lang);
  const units: Alarm["unit"][] = ["tx", "rx", "psu", "system"];
  return (
    <>
      <p>
        {t(
          "Training availability: time without an alarm since run start. Alerts and acknowledgements do not change it.",
          "Khả dụng huấn luyện: tỷ lệ thời gian không có báo động từ đầu lượt. Cảnh báo và xác nhận không làm thay đổi tỷ lệ này.",
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t("Node", "Nút")}</th>
            <th>{t("Alarms", "Báo động")}</th>
            <th>{t("Alerts", "Cảnh báo")}</th>
            <th>{t("Alarm time", "Thời gian báo động")}</th>
            <th>{t("Available", "Sẵn sàng")}</th>
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => {
            const { down, incidents, alerts } = summarize(props, unit);
            return (
              <tr key={unit}>
                <th scope="row">{unit === "system" ? t("System", "Hệ thống") : unit.toUpperCase()}</th>
                <td>{incidents}</td>
                <td>{alerts}</td>
                <td>{(down / 1000).toFixed(1)} s</td>
                <td>{props.now ? `${((1 - down / props.now) * 100).toFixed(2)}%` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
