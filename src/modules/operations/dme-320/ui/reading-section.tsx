"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { MopiensVisualTone } from "@/modules/operations/mopiens-pmdt";
import type { Dme320MeasurementReading, Dme320MonitorLimit } from "../domain/types";
import { formatReading, gaugeRange } from "./presentation";
import styles from "./dme320-ui.module.css";

const compact = (value: number, digits: number): string => Number(value.toFixed(digits)).toString();

export function ReadingSection({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      className={styles.readingSection}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className={styles.readingSectionSummary}>
        <span className={styles.readingSectionToggle} aria-hidden />
        <span>{title}</span>
      </summary>
      <div className={styles.readingSectionContent}>{children}</div>
    </details>
  );
}

export function ReadingBar({
  label,
  source,
  reading,
  limit,
  tone,
  digits,
}: {
  label: string;
  source: string;
  reading: Dme320MeasurementReading;
  limit: Dme320MonitorLimit;
  tone: MopiensVisualTone;
  digits: number;
}) {
  const numeric = typeof reading.value === "number" && Number.isFinite(reading.value) ? reading.value : null;
  const range = gaugeRange(limit, numeric ?? 0);
  const toPercent = (value: number) => Math.max(0, Math.min(100, ((value - range.min) / (range.max - range.min)) * 100));
  const lowAlarm = limit.alarmLow === null ? 0 : toPercent(limit.alarmLow);
  const lowWarning = limit.warningLow === null ? lowAlarm : toPercent(limit.warningLow);
  const highWarning = limit.warningHigh === null ? 100 : toPercent(limit.warningHigh);
  const highAlarm = limit.alarmHigh === null ? highWarning : toPercent(limit.alarmHigh);
  const gradient = `linear-gradient(90deg, #e64835 0% ${lowAlarm}%, #f1a51e ${lowAlarm}% ${lowWarning}%, #16ab54 ${lowWarning}% ${highWarning}%, #f1a51e ${highWarning}% ${highAlarm}%, #e64835 ${highAlarm}% 100%)`;
  const trackStyle = {
    "--dme-reading-position": `${numeric === null ? 0 : toPercent(numeric)}%`,
    "--dme-reading-gradient": gradient,
  } as CSSProperties;
  const thresholds = [
    limit.alarmLow,
    limit.warningLow,
    typeof limit.nominal === "number" ? limit.nominal : null,
    limit.warningHigh,
    limit.alarmHigh,
  ];
  const display = reading.masked
    ? "MASKED"
    : numeric === null
      ? formatReading(reading.value, limit.unit)
      : `${numeric.toFixed(digits)} ${limit.unit}`.trim();

  return (
    <div className={styles.readingCard} data-tone={tone} aria-label={`${source} ${label}`}>
      <div className={styles.readingIdentity}>
        <span className={styles.readingLamp} data-tone={tone} aria-hidden />
        <span>{label}</span>
      </div>
      <div className={styles.readingBody}>
        <strong>{source}</strong>
        <div className={styles.readingThresholds} aria-hidden>
          {thresholds.map((value, index) => (
            <span key={`${label}-${index}`}>{value === null ? "" : compact(value, digits)}</span>
          ))}
        </div>
        <div className={styles.readingTrack} style={trackStyle} aria-hidden>
          <span className={styles.readingPointer} />
        </div>
        <output>{display}</output>
      </div>
    </div>
  );
}

export function ReadingIdentity({
  label,
  source,
  value,
  tone,
}: {
  label: string;
  source: string;
  value: string;
  tone: MopiensVisualTone;
}) {
  return (
    <div className={styles.readingCard} data-tone={tone} aria-label={`${source} ${label}`}>
      <div className={styles.readingIdentity}>
        <span className={styles.readingLamp} data-tone={tone} aria-hidden />
        <span>{label}</span>
      </div>
      <div className={styles.readingBodyPlain}>
        <strong>{source}</strong>
        <output>{value}</output>
      </div>
    </div>
  );
}
