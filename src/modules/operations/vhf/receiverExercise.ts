import { initial, snapshot, transition, type State } from "./engine";
export function receiver(caseNumber: number) {
  const level = caseNumber % 2 === 0;
  return initial({
    runId: `local-rx-${caseNumber}`,
    scenarioId: "local-reception",
    values: {
      rssi: 18,
      sqMode: "RSSI",
      rssiThreshold: level ? 35 : 10,
      speakerVolume: level ? 50 : 0,
    },
    connections: { headset: false },
  });
}

// Scripted test source: no carrier, weak carrier, residual RF, then normal reception.
// The thresholds are TST test levels, not limits claimed by the manufacturer.
export const testLevels = [-10, 12, 4, 18] as const;
export const signalAt = (value: number) =>
  ({ type: "set", source: "trainer", key: "rssi", value }) as const;
export function checkReception(state: State, index: number) {
  const v = state.values;
  if (
    !v.squelch ||
    v.sqMode !== "RSSI" ||
    v.rxFrequency !== 118000 ||
    !snapshot(state).speaker
  )
    return false;
  const key = index % 2 === 0 ? "rssiThreshold" : "speakerVolume";
  const last = state.events.findLast(
    (e) =>
      e.accepted &&
      e.command.type === "set" &&
      e.command.key === key &&
      e.before !== e.after,
  );
  if (
    !last ||
    last.command.source !== "front" ||
    last.command.unit !== "rx" ||
    last.after !== v[key]
  )
    return false;
  let s = state;
  return testLevels.every((level) => {
    s = transition(s, signalAt(level));
    const view = snapshot(s);
    const shouldOpen = level >= 12;
    return view.speaker === shouldOpen && view.sq === shouldOpen;
  });
}
