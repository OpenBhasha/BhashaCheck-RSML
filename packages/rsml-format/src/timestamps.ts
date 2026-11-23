function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

const TIMESTAMP_RE = /(\d+):(\d+):(\d+)[,.](\d+)/;

export function parseTimestamp(text: string): number {
  const match = TIMESTAMP_RE.exec(text.trim());
  if (!match) return 0;
  const [, hours = "0", minutes = "0", seconds = "0", fraction = "0"] = match;
  const ms = Number(fraction.padEnd(3, "0").slice(0, 3));
  return Number(hours) * 3_600_000 + Number(minutes) * 60_000 + Number(seconds) * 1000 + ms;
}

export function formatTimestamp(totalMs: number): string {
  const ms = Math.max(0, Math.round(totalMs));
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms / 60_000) % 60;
  const seconds = Math.floor(ms / 1000) % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(ms % 1000, 3)}`;
}
