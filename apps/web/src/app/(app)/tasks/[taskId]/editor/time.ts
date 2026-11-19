export type TimeParts = { h: number; m: number; s: number; ms: number };

export function splitTime(totalMs: number): TimeParts {
  const ms = Math.max(0, Math.round(totalMs));
  return {
    h: Math.floor(ms / 3_600_000),
    m: Math.floor(ms / 60_000) % 60,
    s: Math.floor(ms / 1000) % 60,
    ms: ms % 1000,
  };
}

export function joinTime({ h, m, s, ms }: TimeParts): number {
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

export function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

export function formatClock(totalMs: number, withHours = false): string {
  const { h, m, s } = splitTime(totalMs);
  return withHours || h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatSeconds(totalMs: number): string {
  return `${(totalMs / 1000).toFixed(2)}s`;
}
