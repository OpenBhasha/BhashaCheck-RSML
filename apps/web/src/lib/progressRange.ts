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

export function periodRange(period: "today" | "week" | "month", today: Date) {
  const from = new Date(today);
  if (period === "week") from.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  if (period === "month") from.setDate(1);
  return { from: isoDate(from), to: isoDate(today) };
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
