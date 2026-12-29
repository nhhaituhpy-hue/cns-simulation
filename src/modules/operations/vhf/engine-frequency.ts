/** §11.1.1, table 78: mixed 25/8⅓ kHz, rounded once at the Hz boundary. */
export function frequency(khz: number): { hz: number; bandwidth: 25 | 8.33 } | null {
  if (!Number.isInteger(khz) || khz < 118000 || khz > 136990 || khz % 5 !== 0) return null;
  const slot = khz % 25;
  if (slot === 20) return null;
  const hz = (khz - slot) * 1000 + (slot === 0 ? 0 : Math.round(((slot / 5 - 1) * 25000) / 3));
  return { hz, bandwidth: slot === 0 ? 25 : 8.33 };
}
