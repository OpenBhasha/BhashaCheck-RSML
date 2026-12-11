import type { Task } from "@bhashacheck/contracts";
import { formatDuration } from "@/lib/format";
import { percent, productivity, share, verification } from "@/lib/taskProgress";

export function ProjectProgress({ tasks }: { tasks: readonly Task[] }) {
  const sum = (value: (task: Task) => number) =>
    tasks.reduce((total, task) => total + value(task), 0);
  const counted = (state: ReturnType<typeof verification>) =>
    tasks.filter((task) => verification(task) === state).length;
  const verifiedMs = sum((task) => task.progress.verifiedMs);
  const segmentMs = sum((task) => task.progress.segmentMs);
  const timed = tasks.filter((task) => task.progress.activeMs && task.progress.verifiedMs);
  const timedTotal = (key: "activeMs" | "verifiedMs") =>
    timed.reduce((total, task) => total + task.progress[key], 0);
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
    ["Productivity", productivity(timedTotal("verifiedMs"), timedTotal("activeMs"))],
  ];
  const label = `${percent(verifiedMs, segmentMs)} verified`;

  return (
    <section className="panel project-progress" aria-label="Progress">
      <div className="small fw-semibold">{label}</div>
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
