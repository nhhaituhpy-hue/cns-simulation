import {attached} from "./cables";
import type { PanelProps } from "./panel";
import css from "./supply.module.css";

// 1300848 Rev.21, fig. 11–14. The face legends are not live voltmeter readings.
export const supplyPorts = [
  ["txDc", "DC OUTPUT", 49, "1 + · 2 GND · 3 NC"],
  ["dc", "DC INPUT", 48, "19.0–31.2 VDC · 1 + · 2 GND · 3 NC"],
  ["ac", "AC INPUT", 49, "IEC C14 · 85–264 VAC · 47–63 Hz"],
  ["rem", "REM1", 50, "TX REM ↔ PSU REM1 · 1/2 RS485± · 3/6 LINE±"],
  ["rem2", "REM2", 50, "2W · 1/2 RS485± · 3/6 LINE±"],
] as const;
type Port = (typeof supplyPorts)[number][0];
type Props = Pick<PanelProps, "lang" | "state" | "send"> & {
  handlePort?:(key:string)=>void;
  probe?: (value: [string, string, string, number, string]) => void;
};
export function Socket({ port, connected }: { port: Port; connected: boolean }) {
  if (port === "rem" || port === "rem2")
    return (
      <svg viewBox="0 0 76 86" aria-hidden="true">
        <rect
          x="1"
          y="1"
          width="74"
          height="84"
          rx="4"
          fill="#363940"
          stroke="#08090c"
          strokeWidth="3"
        />
        <path d="M7 10H68V76H7V60H2V27H7Z" fill="#090a0d" />
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d={`M51 ${18 + 7 * i}h14`}
            stroke="#ccad66"
            strokeWidth="3"
          />
        ))}
        {connected && (
          <>
            <rect x="9" y="9" width="56" height="68" rx="6" fill="#757f8b" />
            <rect x="13" y="14" width="47" height="58" rx="5" fill="#242931" />
            <path
              d="M18 19v47m8-47v47m8-47v47m8-47v47m8-47v47"
              stroke="#434952"
              strokeWidth="4"
            />
          </>
        )}
      </svg>
    );
  if (port === "ac")
    return (
      <svg viewBox="0 0 186 216" aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="182"
          height="212"
          rx="12"
          fill="#16181c"
          stroke="#36383b"
          strokeWidth="4"
        />
        <rect
          x="22"
          y="10"
          width="142"
          height="64"
          rx="4"
          stroke="#040506"
          fill="#282a2e"
          strokeWidth="5"
        />
        <path
          d="M33 20h118M33 27h118M33 34h118M33 41h118M33 48h118M33 55h118"
          stroke="#121315"
          strokeWidth="4"
        />
        <path
          d="M16 85H170V165L136 199H49L16 165Z"
          stroke="#474950"
          strokeWidth="6"
          fill="#090a0b"
        />
        {connected ? (
          <>
            <rect
              x="24"
              y="91"
              width="138"
              height="92"
              rx="19"
              fill="#32353b"
              stroke="#050608"
              strokeWidth="6"
            />
            <path
              d="M48 119h90m-90 12h90m-90 12h90m-90 12h90"
              stroke="#15171c"
              strokeWidth="6"
            />
          </>
        ) : (
          <path
            d="M49 104v34m88-34v34m-44 5v38"
            stroke="#d1c299"
            strokeWidth="10"
          />
        )}
      </svg>
    );
  const output = port === "txDc";
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="156"
        height="156"
        rx="9"
        stroke="#333739"
        strokeWidth="3"
        fill="#86898b"
      />
      <circle
        cx="80"
        cy="80"
        r="73"
        fill="#1b1c20"
        stroke="#46484d"
        strokeWidth="5"
      />
      <circle
        cx="80"
        cy="80"
        r="55"
        fill="#101114"
        stroke={output ? "#454649" : "#cacbcb"}
        strokeWidth="6"
      />
      <path d="M42 24h76L107 6H53Z" fill="#b1b3b7" />
      {[
        [15, 16],
        [145, 144],
      ].map(([x, y]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r="8"
          fill="#51535b"
          stroke="#dbdcde"
          strokeWidth="3"
        />
      ))}
      {connected ? (
        <>
          <circle
            cx="80"
            cy="80"
            r="48"
            fill="#34383e"
            stroke="#0d0e11"
            strokeWidth="7"
          />
          <circle
            cx="80"
            cy="80"
            r="35"
            fill="#1e2025"
            stroke="#61636a"
            strokeWidth="8"
            strokeDasharray="3 5"
          />
          <circle cx="80" cy="80" r="19" fill="#121418" />
        </>
      ) : (
        [
          [53, 68],
          [107, 68],
          [80, 104],
        ].map(([x, y]) => (
          <circle
            key={x}
            cx={x}
            cy={y}
            r={output ? 10 : 7}
            fill={output ? "#050506" : "#e5e4dc"}
            stroke={output ? "#55575f" : "#898889"}
            strokeWidth="3"
          />
        ))
      )}
    </svg>
  );
}
export function SupplyRear({ state, send, lang, probe, handlePort }: Props) {
  const vi = lang === "vi";
  return (
    <section
      data-unit="PSU"
      className={css.rearFace}
      aria-label={`${state.values.psuModel} · ${vi ? "Mặt sau" : "Rear panel"}`}
    >
      <div className={css.metal}>
        <div className={css.ground} aria-hidden="true">
          <b>GND</b>
          <span />
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="12" cy="12" r="11" />
            <path d="M12 4v8M5 12h14M7 15h10M10 18h4" />
          </svg>
        </div>
        <svg
          className={css.caution}
          role="img"
          aria-label={vi ? "Cảnh báo phóng tĩnh điện" : "ESD warning"}
          viewBox="0 0 42 38"
        >
          <path
            d="M21 2L40 36H2Z"
            fill="#ffd339"
            stroke="#202225"
            strokeWidth="2"
          />
          <path
            d="M12 28l2-6 4-4 2-6q2 0 2 2v4l2-2 4 5 1 8-8 3-4-6-3 4z"
            fill="#1e2023"
          />
          <path d="M10 16l22 16" stroke="#ffd339" strokeWidth="4" />
          <path d="M10 16l22 16" stroke="#1e2023" strokeWidth="1.9" />
        </svg>
        {supplyPorts.map(([key, label, page, pins]) => {
          const connected = attached(state,key,"psu");
          const inspect = () => probe?.([key, label, "psu", page, pins]);
          const disabled = !!state.allowed && !state.allowed.includes(key);
          return (
            <button
              key={key}
              data-socket={key}
              type="button"
              className={css[key]}
              aria-label={`PSU ${label}`}
              aria-pressed={connected}
              aria-disabled={disabled}
              title={`${label} · ${connected ? (vi ? "Đã cắm" : "Connected") : vi ? "Đã rút" : "Disconnected"} · ${pins} · PDF ${page}`}
              onFocus={inspect}
              onClick={() => {
                inspect();
                if(handlePort)return handlePort(key);
                if (!disabled)
                  send({
                    type: "connect",
                    source: "rear",
                    key,
                    value: !connected,
                  });
              }}
            >
              <Socket port={key} connected={connected} />
              <span>
                {key === "txDc" ? (
                  <>
                    28.5VDC
                    <br />
                    Output
                  </>
                ) : key === "dc" ? (
                  "DC Input"
                ) : key === "ac" ? (
                  <>
                    100-240 VAC
                    <br />
                    47-63 Hz
                  </>
                ) : (
                  label
                )}
              </span>
            </button>
          );
        })}
        <span className={css.fuse}>T4A L250V</span>
      </div>
    </section>
  );
}
