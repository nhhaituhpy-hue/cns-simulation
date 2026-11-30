"use client";

import { useEffect, useState } from "react";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

function formatPmdtDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function PmdtStatusBar() {
  const alert = useVorPmdtStore((state) => state.data.alert);
  const protection = useVorPmdtStore((state) => state.protectionState);
  const initialization = useVorPmdtStore((state) => state.lcu.initialization);
  const initializationLabel = initialization ? `LCU initialization: ${initialization.remaining.toFixed(1)} s` : null;
  const protectionLabel = protection.phase === "cold-transfer" ? `Cold standby: ${protection.remaining.toFixed(1)} s`
    : protection.phase === "restart-wait" ? `Restart ${protection.restartAttempts + 1}: ${protection.remaining.toFixed(1)} s`
      : protection.phase === "lockout" ? "Monitor lockout" : null;
  const securityLevel = useVorPmdtStore((state) => state.securityLevel);
  const authenticatedUserId = useVorPmdtStore((state) => state.authenticatedUserId);
  const configuredTimestamp = useVorPmdtStore((state) => state.data.timestamp);
  const [timestamp, setTimestamp] = useState(configuredTimestamp);

  useEffect(() => {
    const updateTimestamp = () => setTimestamp(formatPmdtDateTime(new Date()));
    updateTimestamp();
    const timer = window.setInterval(updateTimestamp, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <footer className="pmdt-statusbar">
      <span title={protectionLabel || initializationLabel ? "Simulator status — not firmware message text" : undefined} className={`pmdt-statusbar-path ${alert ? "pmdt-status-alarm" : "pmdt-status-ok"}`}>
        {protectionLabel ? <span>{protectionLabel}</span> : null}
        {protectionLabel && initializationLabel ? " · " : null}
        {initializationLabel ? <span>{initializationLabel}</span> : null}
        {!protectionLabel && !initializationLabel ? (alert ? "Alert" : "Ready") : null}
      </span>
      <span className="pmdt-statusbar-segment">CAP</span>
      <span className="pmdt-statusbar-segment">NUM</span>
      <span className="pmdt-statusbar-segment">{securityLevel ? `Level ${securityLevel}` : ""}</span>
      <span className="pmdt-statusbar-segment">{authenticatedUserId ?? ""}</span>
      <time className="pmdt-statusbar-segment font-mono tabular-nums">{timestamp}</time>
    </footer>
  );
}
