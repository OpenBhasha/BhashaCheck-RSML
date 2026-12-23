"use client";

import {
  MAX_PROGRESS_DAYS,
  PROGRESS_GROUPS,
  type ProgressGroup,
  type ProgressMetrics,
  progressQuerySchema,
  type ProgressResponse,
  TASK_STAGES,
  type TaskStage,
} from "@bhashacheck/contracts";
import { useState } from "react";
import { formatDuration } from "@/lib/format";
import {
  GROUP_LABELS,
  isoDate,
  type Period,
  PERIOD_LABELS,
  periodLabel,
  periodRange,
  PERIODS,
  rangeLabel,
  shiftRange,
} from "@/lib/progressRange";
import { useProgress } from "@/lib/queries";
import { errorMessage } from "./forms";
import { Pagination, usePagination } from "./pagination";

const COLUMNS: { label: string; value: (metrics: ProgressMetrics) => string }[] = [
  { label: "Active time", value: (metrics) => formatDuration(metrics.activeMs) },
  { label: "Tasks", value: (metrics) => metrics.tasks.toLocaleString() },
  { label: "Verified audio", value: (metrics) => formatDuration(metrics.audioMs) },
  { label: "Segments", value: (metrics) => metrics.segments.toLocaleString() },
  { label: "Verified speech", value: (metrics) => formatDuration(metrics.speechMs) },
  { label: "Submitted", value: (metrics) => metrics.submitted.toLocaleString() },
];

const EVERYONE = "Everyone";

const STAGE_LABELS: Record<TaskStage, string> = {
  transcription: "Annotation",
  verification: "Review",
};

type Row = { key: string; lead: string[]; metrics: ProgressMetrics; isTotal?: boolean };

function MetricsTable({
  leading,
  rows,
  footer = [],
}: {
  leading: string[];
  rows: Row[];
  footer?: Row[];
}) {
  const paging = usePagination(rows);
  return (
    <div className="mb-3">
      <div className="panel-table">
        <table className="table">
          <thead>
            <tr>
              {leading.map((label) => (
                <th key={label}>{label}</th>
              ))}
              {COLUMNS.map((column) => (
                <th key={column.label}>{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...paging.rows, ...footer].map((row) => (
              <tr key={row.key} className={row.isTotal ? "progress-total" : undefined}>
                {leading.map((label, index) => (
                  <td key={label}>{row.lead[index]}</td>
                ))}
                {COLUMNS.map((column) => (
                  <td key={column.label}>{column.value(row.metrics)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination paging={paging} />
    </div>
  );
}

function ProgressTables({ data, group }: { data: ProgressResponse; group: ProgressGroup }) {
  if (data.people.length === 0) {
    return (
      <div className="panel empty-state">
        <i className="bi bi-bar-chart" aria-hidden="true" />
        No work in these dates.
      </div>
    );
  }
  const totals: Row[] = data.people.map((person) => ({
    key: person.id,
    lead: [person.name],
    metrics: person.total,
  }));
  const everyone = {
    key: "everyone",
    lead: [EVERYONE],
    metrics: data.everyone.total,
    isTotal: true,
  };
  const breakdown = [...data.everyone.periods]
    .sort((a, b) => b.start.localeCompare(a.start))
    .flatMap((all): Row[] => {
      const label = periodLabel(all.start, group);
      const rows: Row[] = data.people.flatMap((person) =>
        person.periods
          .filter((period) => period.start === all.start)
          .map((period) => ({
            key: `${all.start} ${person.id}`,
            lead: [label, person.name],
            metrics: period,
          })),
      );
      return [...rows, { key: all.start, lead: [label, EVERYONE], metrics: all, isTotal: true }];
    });
  return (
    <>
      <h5>Totals</h5>
      <MetricsTable leading={["Person"]} rows={totals} footer={[everyone]} />
      <h5>By {GROUP_LABELS[group].toLowerCase()}</h5>
      <MetricsTable leading={[GROUP_LABELS[group], "Person"]} rows={breakdown} />
    </>
  );
}

export function ProgressView({ projectId }: { projectId?: string }) {
  const [today] = useState(() => new Date());
  const [period, setPeriod] = useState<Period>("week");
  const [group, setGroup] = useState<ProgressGroup>("day");
  const [custom, setCustom] = useState(() => periodRange("month", today));
  const [offset, setOffset] = useState(0);
  const [stage, setStage] = useState<TaskStage | undefined>(undefined);
  const range =
    period === "custom" ? custom : period === "all" ? null : periodRange(period, today, offset);
  const input = {
    ...range,
    group,
    stage,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const checked = progressQuerySchema.safeParse(input);

  function step(direction: -1 | 1): void {
    if (period === "custom") setCustom(shiftRange(custom, direction, today));
    else setOffset(offset + direction);
  }

  return (
    <>
      <div className="progress-controls">
        <div className="btn-group" role="group" aria-label="Period">
          {PERIODS.map((value) => (
            <button
              key={value}
              type="button"
              className={`btn btn-sm ${value === period ? "btn-primary" : "btn-outline-secondary"}`}
              aria-pressed={value === period}
              onClick={() => {
                setPeriod(value);
                setOffset(0);
              }}
            >
              {PERIOD_LABELS[value]}
            </button>
          ))}
        </div>
        {range && checked.success ? (
          <div className="period-nav">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              title="Previous period"
              aria-label="Previous period"
              onClick={() => step(-1)}
            >
              <i className="bi bi-chevron-left" />
            </button>
            <span aria-live="polite">{rangeLabel(range)}</span>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              title="Next period"
              aria-label="Next period"
              disabled={range.to >= isoDate(today)}
              onClick={() => step(1)}
            >
              <i className="bi bi-chevron-right" />
            </button>
          </div>
        ) : null}
        {period === "custom"
          ? (["from", "to"] as const).map((edge) => (
              <label key={edge}>
                {edge === "from" ? "From" : "To"}
                <input
                  type="date"
                  className="form-control form-control-sm"
                  max={isoDate(today)}
                  value={custom[edge]}
                  onChange={(event) => setCustom({ ...custom, [edge]: event.target.value })}
                />
              </label>
            ))
          : null}
        <label>
          Work
          <select
            className="form-select form-select-sm"
            value={stage ?? ""}
            onChange={(event) =>
              setStage(TASK_STAGES.find((value) => value === event.target.value))
            }
          >
            <option value="">All</option>
            {TASK_STAGES.map((value) => (
              <option key={value} value={value}>
                {STAGE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Group by
          <select
            className="form-select form-select-sm"
            value={group}
            onChange={(event) =>
              setGroup(PROGRESS_GROUPS.find((value) => value === event.target.value) ?? "day")
            }
          >
            {PROGRESS_GROUPS.map((value) => (
              <option key={value} value={value}>
                {GROUP_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {checked.success ? (
        <ProgressResults query={checked.data} projectId={projectId} />
      ) : (
        <div className="alert alert-warning">
          Pick a start date on or before the end date, at most {MAX_PROGRESS_DAYS} days apart.
        </div>
      )}
    </>
  );
}

function ProgressResults({
  query,
  projectId,
}: {
  query: Parameters<typeof useProgress>[0];
  projectId: string | undefined;
}) {
  const progress = useProgress(query, projectId);
  if (progress.isPending) return <p className="muted">Loading progress…</p>;
  if (progress.isError) {
    return <div className="alert alert-danger">{errorMessage(progress.error)}</div>;
  }
  return <ProgressTables data={progress.data} group={query.group} />;
}
