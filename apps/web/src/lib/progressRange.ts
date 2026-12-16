import type { ProgressGroup } from "@bhashacheck/contracts";

export const PERIODS = ["today", "week", "month", "all", "custom"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  all: "All time",
  custom: "Custom",
};

export const GROUP_LABELS: Record<ProgressGroup, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
};

export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

export type DateRange = { from: string; to: string };

const DAY_MS = 86_400_000;

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(date.getDate() + days);
  return next;
}

function parseDate(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

export function periodRange(
  period: "today" | "week" | "month",
  today: Date,
  offset = 0,
): DateRange {
  let from = addDays(today, offset);
  let to = from;
  if (period === "week") {
    from = addDays(today, 7 * offset - ((today.getDay() + 6) % 7));
    to = addDays(from, 6);
  }
  if (period === "month") {
    from = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    to = new Date(today.getFullYear(), today.getMonth() + offset + 1, 0);
  }
  return { from: isoDate(from), to: isoDate(to > today ? today : to) };
}

export function shiftRange(range: DateRange, direction: -1 | 1, today: Date): DateRange {
  const from = parseDate(range.from);
  const to = parseDate(range.to);
  const length = Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;
  const shifted = addDays(to, direction * length);
  const end = shifted > today ? today : shifted;
  return { from: isoDate(addDays(end, 1 - length)), to: isoDate(end) };
}

export function rangeLabel({ from, to }: DateRange): string {
  return from === to
    ? periodLabel(from, "day")
    : `${periodLabel(from, "day")} – ${periodLabel(to, "day")}`;
}

export function periodLabel(start: string, group: ProgressGroup): string {
  const date = new Date(`${start}T00:00:00`);
  if (group === "month") {
    return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }
  const day = date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return group === "week" ? `Week of ${day}` : day;
}
