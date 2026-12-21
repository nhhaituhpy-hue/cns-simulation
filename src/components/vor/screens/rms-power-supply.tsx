"use client";

import type { VorIndicatorColor, VorPmdtData, VorRmsCurrentRow, VorRmsVoltageRow } from "@/lib/vor-types";
import {
  resolveVorField,
  resolveVorStatus,
  useVorPmdtStore,
} from "@/stores/vor-pmdt-store";

const indicatorClasses: Record<VorIndicatorColor, string> = {
  green: "pmdt-rms-indicator--green",
  yellow: "pmdt-rms-indicator--yellow",
  red: "pmdt-rms-indicator--red",
  gray: "pmdt-rms-indicator--gray",
};

function Indicator({ color, label }: { color: VorIndicatorColor; label: string }) {
  const letter = color === "green" ? "G" : color === "yellow" ? "Y" : color === "red" ? "R" : "";
  return (
    <span aria-label={`${label}: ${color}`} className={`pmdt-rms-indicator ${indicatorClasses[color]}`} title={`${label}: ${color}`}>
      {letter}
    </span>
  );
}

// Keep the original array indices for field overrides, even when the two lists differ.
export function rmsPowerRows({ rmsVoltageData, rmsCurrentData }: VorPmdtData) {
  const currents = new Map(rmsCurrentData.map((row, index) => [row.parameter, { row, index }]));
  return rmsVoltageData.map((row, index) => ({
    voltage: { row, index },
    current: currents.get(row.parameter),
  }));
}

function ReadingHeaders({ unit }: { unit: "Volts" | "Amps" }) {
  return (
    <>
      {["Low", "Pre-Low", unit, "Pre-High", "High"].map((label) => (
        <th key={label} scope="col">{label}</th>
      ))}
    </>
  );
}

function ReadingCells({ row, index }: { row: VorRmsVoltageRow | VorRmsCurrentRow; index: number }) {
  const overrides = useVorPmdtStore((state) => state.overrides);
  const prefix = "volts" in row ? `rmsVoltageData.${index}` : `rmsCurrentData.${index}`;
  const digits = "volts" in row && index < 8 ? 2 : 1;
  const reading = "volts" in row ? "volts" : "amps";
  const value = "volts" in row ? row.volts : row.amps;
  const format = (field: string, base: number) =>
    Number(resolveVorField(base, `${prefix}.${field}`, overrides)).toFixed(digits);

  return (
    <>
      <td>{format("low", row.low)}</td>
      <td>{format("preLow", row.preLow)}</td>
      <td data-vor-field-id={`${prefix}.${reading}`}>{format(reading, value)}</td>
      <td>{format("preHigh", row.preHigh)}</td>
      <td>{format("high", row.high)}</td>
    </>
  );
}

export function RmsPowerSupply() {
  const data = useVorPmdtStore((state) => state.data);
  const overrides = useVorPmdtStore((state) => state.overrides);

  const rows = rmsPowerRows(data);
  const firstCurrent = rows.findIndex(({ current }) => current);

  // BCPS Comm Fault indicators
  const bcps1Val = resolveVorField(data.bcpsCommFaults.bcps1, "bcpsCommFaults.bcps1", overrides);
  const bcps1Color = resolveVorStatus(bcps1Val ? "red" : "green", "bcpsCommFaults.bcps1", overrides);
  const bcps2Val = resolveVorField(data.bcpsCommFaults.bcps2, "bcpsCommFaults.bcps2", overrides);
  const bcps2Color = resolveVorStatus(bcps2Val ? "red" : "green", "bcpsCommFaults.bcps2", overrides);

  return (
    <div className="pmdt-rms-power-screen flex flex-col gap-4 p-3 text-[11px]">
      <div className="pmdt-rms-flat-panel">
        <table className="pmdt-rms-readings" aria-label="Power Supply Data">
          <colgroup>
            <col className="pmdt-rms-parameter" />
            <col span={5} />
            <col className="pmdt-rms-separator" />
            <col span={5} />
          </colgroup>
          <thead>
            <tr>
              <td />
              <ReadingHeaders unit="Volts" />
              {firstCurrent === 0 && <><td /><ReadingHeaders unit="Amps" /></>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ voltage, current }, index) => (
              <tr key={voltage.row.parameter}>
                <th scope="row">{voltage.row.parameter}</th>
                <ReadingCells {...voltage} />
                {index === firstCurrent - 1 && <><td /><ReadingHeaders unit="Amps" /></>}
                {current && <><td /><ReadingCells {...current} /></>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* BCPS Comm Fault Status */}
      <section className="flex gap-6 border border-[var(--cns-border-subtle)] bg-[#111827] px-4 py-3">
        <div data-vor-field-id="bcpsCommFaults.bcps1" className="flex items-center gap-2">
          <span>BCPS 1 Comm Fault</span>
          <Indicator color={bcps1Color} label="BCPS 1 Comm Fault" />
        </div>
        <div data-vor-field-id="bcpsCommFaults.bcps2" className="flex items-center gap-2">
          <span>BCPS 2 Comm Fault</span>
          <Indicator color={bcps2Color} label="BCPS 2 Comm Fault" />
        </div>
      </section>
    </div>
  );
}
