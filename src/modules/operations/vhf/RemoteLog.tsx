import { useMemo, useState } from "react";
import type { Alarm, Event, State } from "./engine";
import type { PanelProps } from "./panel";
import { clock, Stats, words, type Lang } from "./RemoteReadouts";
import s from "./Remote.module.css";

const messages: Record<string, string> = {
  pa: "Lỗi công suất đầu ra PA",
  phase: "Lỗi chỉnh pha RF",
  highSwr: "SWR cao",
  modulator: "Mất khóa dao động nội TX",
  txLo: "Mất khóa dao động nội TX",
  rxLo: "Mất khóa dao động nội RX",
  rxRf: "Mất khóa dao động nội RX",
  stuck: "Kẹt PTT",
  timeout: "Quá thời gian phát",
  txAc: "Mất AC máy phát",
  rxAc: "Mất AC máy thu",
  rxPower: "Nguồn máy thu",
  rxAnt: "Mất kết nối anten thu",
  weak: "Tín hiệu yếu hoặc S/N thấp",
  txForced: "Ép báo động TX",
  rxForced: "Ép báo động RX",
  externalTx: "Báo động ngoài TX",
  externalRx: "Báo động ngoài RX",
  txPowerLoss: "TX mất nguồn",
  rxPowerLoss: "RX mất nguồn",
  psu: "Mất đầu ra bộ nguồn",
  ac: "Nguồn AC không khả dụng",
  dc: "Nguồn DC không khả dụng hoặc ngoài giới hạn",
  psuBus: "Mất giám sát bộ nguồn",
  link: "Mất cáp thu phát",
  lan1: "LAN1 không khả dụng",
  lan2: "LAN2 không khả dụng",
  rcms: "Mất kết nối RCMS",
  mdt: "Mất kết nối MDT",
  sip: "Mất phiên SIP",
  temperature: "Nhiệt độ PA",
  txCurrent: "Dòng PA",
  volts: "Nguồn TX 28 V",
  txLoLevel: "Mức dao động nội TX",
  rxTemperature: "Nhiệt độ RX",
  rxCurrent: "Dòng DC RX",
  lnaCurrent: "Dòng LNA",
  ifCurrent: "Dòng IF",
  rxLoLevel: "Mức dao động nội RX",
  psuTemperature: "Nhiệt độ PSU",
  psuCurrent: "Dòng PSU",
};
export const alarmTitle = (a: Alarm, lang: Lang) =>
  lang === "vi" ? (messages[a.id] ?? a.title) : a.title;

function EventRow({ event, lang }: { event: Event; lang: Lang }) {
  const { command: c, accepted, reason, at, before, after } = event;
  const t = words(lang);
  const actions: Record<string, string> = {
    set: "Đặt",
    recall: "Gọi kênh",
    store: "Lưu kênh",
    ack: "Xác nhận",
    power: "Nguồn",
    press: "Nhấn PTT",
    release: "Nhả PTT",
    connect: "Kết nối",
    tick: "Bộ định thời",
    access: "Quyền",
    inspect: "Kiểm tra",
    main: "Màn hình chính",
  };
  return (
    <tr data-tone={!accepted ? "warn" : undefined}>
      <td>
        {clock(at)} · #{event.seq}
      </td>
      <td>
        {c.source.toUpperCase()} {c.unit?.toUpperCase()}
      </td>
      <td>
        {t(c.type, actions[c.type] ?? c.type)} {c.key}
      </td>
      <td>
        {before !== undefined && `${before} → `}
        {String(after ?? c.value ?? "")}
      </td>
      <td>
        {!accepted && t("Rejected: ", "Từ chối: ")}
        {reason}
      </td>
    </tr>
  );
}

type Props = Pick<PanelProps, "send" | "lang"> &
  Pick<State, "events" | "history" | "now"> & {
    onReviewAck?: () => void;
    online: boolean;
    alarms: Alarm[];
    ackLocked?: (alarm: Alarm) => boolean;
  };
export function Log({
  lang,
  send,
  online,
  onReviewAck,
  ackLocked,
  alarms,
  history,
  events,
  now,
}: Props) {
  const t = words(lang);
  const [tab, setTab] = useState(0);
  const [count, more] = useState(40);
  const active = alarms.filter((a) => !a.ack).length;
  const labels = [
    `${t("Active", "Đang báo")} (${active})`,
    `${t("Acknowledged", "Đã xác nhận")} (${alarms.length - active})`,
    t("History", "Lịch sử"),
    t("Events", "Sự kiện"),
    t("Statistics", "Thống kê"),
  ];
  const states = {
    active: t("Active", "Đang báo"),
    ack: t("Acknowledged", "Đã xác nhận"),
    cleared: t("Cleared", "Đã hết"),
  };
  const alarmTime = (at: number) => at < 0 ? t(`Before handover (${at} ms)`, `Trước nhận ca (${at} ms)`) : clock(at);
  const live = alarms.filter((a) => a.ack === (tab === 1));
  const visible = useMemo(
    () =>
      tab === 3
        ? [
            ...events.filter((e) => e.command.source !== "trainer"),
            ...history,
          ].sort((a, b) => a.at - b.at)
        : [],
    [tab, events, history],
  );
  const size =
    tab === 2 ? history.length : tab === 3 ? visible.length : live.length;
  return (
    <>
      <div className={s.tabs}>
        {labels.map((label, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={tab === i}
            onClick={() => {
              if (i === 1 && alarms.some((a) => a.ack)) onReviewAck?.();
              setTab(i);
              more(40);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={s.scroll} key={tab}>
        {tab === 4 ? (
          <Stats lang={lang} history={history} now={now} />
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  {(tab === 3
                    ? [
                        t("Time", "Giờ"),
                        t("Source", "Nguồn"),
                        t("Event", "Sự kiện"),
                        t("Value", "Giá trị"),
                        t("Result", "Kết quả"),
                      ]
                    : [
                        tab === 2 ? t("Time", "Giờ") : t("Level", "Mức"),
                        t("Node", "Nút"),
                        t("Message", "Thông báo"),
                        t("Status", "Trạng thái"),
                      ]
                  ).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tab === 3
                  ? visible
                      .slice(-count)
                      .reverse()
                      .map((e, i) =>
                        "command" in e ? (
                          <EventRow key={e.seq} event={e} lang={lang} />
                        ) : (
                          <tr key={`alarm-${visible.length - i}`}>
                            <td>{alarmTime(e.at)}</td>
                            <td>{e.alarm.unit.toUpperCase()}</td>
                            <td>{alarmTitle(e.alarm, lang)}</td>
                            <td>{e.alarm.module}</td>
                            <td>{states[e.status]}</td>
                          </tr>
                        ),
                      )
                  : tab === 2
                    ? history
                        .slice(-count)
                        .reverse()
                        .map(({ alarm: a, status, at }, i) => (
                          <tr key={history.length - i}>
                            <td>{alarmTime(at)}</td>
                            <td>{a.unit.toUpperCase()}</td>
                            <td>{alarmTitle(a, lang)}</td>
                            <td>{states[status]}</td>
                          </tr>
                        ))
                    : live.map((a) => (
                        <tr
                          key={a.id}
                          data-tone={a.severity === "alarm" ? "bad" : "warn"}
                        >
                          <td>
                            {a.severity === "alarm"
                              ? t("Alarm", "Báo động")
                              : t("Alert", "Cảnh báo")}
                          </td>
                          <td>
                            {a.unit.toUpperCase()} · {a.module}
                          </td>
                          <td>
                            <b>{alarmTitle(a, lang)}</b> · PDF {a.page}
                          </td>
                          <td>
                            {a.ack ? (
                              "ACK"
                            ) : (
                              <button
                                type="button"
                                disabled={!online || ackLocked?.(a)}
                                aria-label={`${t("Acknowledge", "Xác nhận")} ${alarmTitle(a, lang)}`}
                                onClick={() =>
                                  send({
                                    type: "ack",
                                    source: "rcms",
                                    key: a.id,
                                  })
                                }
                              >
                                {t("Acknowledge", "Xác nhận")}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
            {size === 0 && (
              <p>
                {tab === 0
                  ? t("No unacknowledged alarms", "Không có báo động mới")
                  : t("No records", "Không có bản ghi")}
              </p>
            )}
            {tab >= 2 && size > count && (
              <button type="button" onClick={() => more(count + 40)}>
                {t("Show more", "Xem thêm")}
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}
