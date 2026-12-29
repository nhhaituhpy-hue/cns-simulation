/** TST listening monitor. Normalised mixer gains, not calibrated sound pressure. */
export function mix(input: {
  audio: boolean;
  signal: boolean;
  sidetone: boolean;
  connected: boolean;
  level: number;
  side: number;
  master: number;
}) {
  const fraction = (n: number) =>
    Number.isFinite(n) ? Math.min(100, Math.max(0, n)) / 100 : 0;
  const master = fraction(input.master) * 0.08;
  const rx =
    input.audio && input.connected ? fraction(input.level) * master : 0;
  return {
    rx: input.signal ? rx : 0,
    noise: input.signal ? 0 : rx * 0.6,
    sidetone: input.sidetone ? fraction(input.side) * master : 0,
  };
}
