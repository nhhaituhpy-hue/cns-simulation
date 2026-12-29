"use client";

import { useMemo, useState } from "react";
import { secondaryButtonClassName } from "@/components/exams/shared";
import { journalReplayPayload } from "@/lib/scenario-exams/results";
import type { ScenarioExamReviewSubject } from "@/lib/scenario-exams/types";
import { parseVsatScenarioDefinition, replayScenario } from "@/modules/operations/vsat/scenario";
import { reasonText, snapshot } from "@/modules/operations/vsat/engine";

// Read-only reconstruction for examiners. Never feed a replay into the score editor.
export function VsatExamReplay({ subject }: { subject: ScenarioExamReviewSubject }) {
  const [position, seek] = useState<number | null>(null);
  const { itemId, result, revision } = subject;
  const definition = useMemo(() => parseVsatScenarioDefinition(subject.definition), [subject.definition]);
  const active = position !== null;
  const validated = useMemo(() => {
    if (!active || !definition || !itemId || !result || result.moduleId !== "vsat" || result.sessionItemId !== itemId
      || result.scenarioId !== definition.id || result.revision !== revision) return null;
    return replayScenario(definition, journalReplayPayload(result.payload), itemId);
  }, [active, definition, itemId, result, revision]);
  if (subject.status !== "submitted" && subject.status !== "timed_out") return null;
  if (position === null) return <button className={`${secondaryButtonClassName} w-fit`} type="button" onClick={() => seek(0)}>
    Phát lại VSAT / Replay VSAT
  </button>;
  const error = <p role="alert">Không thể phát lại minh chứng. / Evidence cannot be replayed.</p>;
  if (!validated || !definition) return error;
  const { events, scenarioId, runId } = validated;
  const event = events[position - 1];
  const frame = position === events.length ? validated : replayScenario(definition, {
    runId, scenarioId, now: event?.at ?? 0, events: events.slice(0, position),
  }, runId);
  if (!frame) return error;
  const link = snapshot(frame);
  return <section aria-label="Phát lại VSAT / Replay VSAT" className="grid min-w-0 gap-3 rounded border border-[var(--border)] p-3 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <button className={secondaryButtonClassName} type="button" disabled={!position} onClick={() => seek(position - 1)}>Trước / Previous event</button>
      <input className="min-w-0 flex-1" type="range" aria-label="Vị trí / Event position" min={0} max={events.length} value={position}
        onChange={e => seek(e.target.valueAsNumber)} />
      <button className={secondaryButtonClassName} type="button" disabled={position >= events.length} onClick={() => seek(position + 1)}>Sau / Next event</button>
    </div>
    <div aria-live="polite" aria-label="Trạng thái phát lại / Replay state" className="grid gap-1 [overflow-wrap:anywhere]">
      <strong>{frame.chain === "scpc" ? "SCPC" : "TDM/TDMA"} · {position}/{events.length} · {frame.now} ms</strong>
      {event ? <p>#{event.seq} · {event.at} ms · {event.command.source} · {event.command.type} {event.command.key} {String(event.command.value ?? "")} · {String(event.before ?? "—")} → {String(event.after ?? "—")} · {reasonText(event.reason, "vi")} / {reasonText(event.reason, "en")}</p>
        : <p>Ban đầu / Initial state</p>}
      <p>TX {link.tx ? "ON" : "OFF"} · RX {link.rx ? "ON" : "OFF"} · {link.lock ? "LOCK" : "UNLOCK"} · Eb/No {link.ebNo} dB · C/N {link.cn} dB</p>
      <p>Dịch vụ / Service: {link.service ? "ON" : "OFF"} · {link.throughput} kb/s · Mất gói / Loss: {link.loss}%</p>
      <p>Cảnh báo / Alarms: {link.alarms.map(a => `${a.vi} / ${a.title}`).join(" · ") || "—"}</p>
    </div>
  </section>;
}
