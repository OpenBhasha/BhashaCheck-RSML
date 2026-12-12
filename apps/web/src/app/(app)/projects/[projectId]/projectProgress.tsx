import type { Task } from "@bhashacheck/contracts";
import Link from "next/link";
import { formatDuration } from "@/lib/format";
import {
  activeTotals,
  percent,
  productivity,
  share,
  verification,
  werText,
} from "@/lib/taskProgress";
import { taskTitle } from "@/lib/taskText";

export function ProjectProgress({
  tasks,
  next,
}: {
  tasks: readonly Task[];
  next: Task | undefined;
}) {
  const sum = (value: (task: Task) => number) =>
    tasks.reduce((total, task) => total + value(task), 0);
  const counted = (state: ReturnType<typeof verification>) =>
    tasks.filter((task) => verification(task) === state).length;
  const verifiedMs = sum((task) => task.progress.verifiedMs);
  const segmentMs = sum((task) => task.progress.segmentMs);
  const timed = tasks.filter((task) => task.progress.activeMs && task.progress.verifiedMs);
  const timedTotal = (key: "activeMs" | "verifiedMs") =>
    timed.reduce((total, task) => total + task.progress[key], 0);
  const average = (
    key: "segmentWer" | "minuteWer",
    weight: "comparedSegments" | "comparedMinutes",
  ) => {
    const compared = sum((task) => task.progress[weight]);
    const total = sum((task) => (task.progress[key] ?? 0) * task.progress[weight]);
    return compared ? total / compared : null;
  };
  const stats = [
    ["Tasks", String(tasks.length)],
    ["Verified", String(counted("done"))],
    ["In progress", String(counted("progress"))],
    ["Not started", String(counted("new"))],
    ["Flags", String(sum((task) => task.progress.flagged))],
    [
      "Verified audio",
      `${formatDuration(sum((task) => task.progress.verifiedRawMs))} / ${formatDuration(sum((task) => task.audio.durationMs))}`,
    ],
    ["Verified speech", `${formatDuration(verifiedMs)} / ${formatDuration(segmentMs)}`],
    [
      "Verified words",
      `${sum((task) => task.progress.verifiedWords).toLocaleString()} / ${sum((task) => task.progress.words).toLocaleString()}`,
    ],
    ["Avg. Segment WER", werText(average("segmentWer", "comparedSegments"))],
    ["Avg. Minute WER", werText(average("minuteWer", "comparedMinutes"))],
    ["Productivity", productivity(timedTotal("verifiedMs"), timedTotal("activeMs"))],
    ...activeTotals(tasks).map((person) => [
      `Active time: ${person.name}`,
      formatDuration(person.activeMs),
    ]),
  ];
  const label = `${percent(verifiedMs, segmentMs)} verified`;

  return (
    <section className="panel project-progress" aria-label="Progress">
      <div className="project-progress-head">
        <span className="small fw-semibold">{label}</span>
        {next ? (
          <Link
            href={`/tasks/${next.id}`}
            className="btn btn-sm btn-primary"
            title={taskTitle(next)}
          >
            <i className="bi bi-play-fill" aria-hidden="true" /> Continue
          </Link>
        ) : null}
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Verified speech"
        aria-valuetext={label}
        aria-valuenow={Math.round(100 * share(verifiedMs, segmentMs))}
      >
        <span style={{ width: percent(verifiedMs, segmentMs) }} />
      </div>
      <dl>
        {stats.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
