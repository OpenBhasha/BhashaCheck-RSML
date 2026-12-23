import { type Task, TASK_STAGES, TASK_STATUSES } from "@bhashacheck/contracts";
import { TASK_STAGE_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";
import {
  CONFIDENCE_FILTERS,
  DURATION_FILTERS,
  METADATA_FILTERS,
  metadataValues,
  NOBODY,
  PROGRESS_FILTERS,
  SCORE_COLUMNS,
  TASK_SORTS,
  type TaskView,
} from "@/lib/taskList";

type Option = readonly [value: string, label: string];

function Select({
  label,
  value,
  options,
  all,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly Option[];
  all?: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      className="form-select form-select-sm"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {all ? <option value="">{all}</option> : null}
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}

function people(tasks: readonly Task[], role: "assignee" | "reviewer"): Option[] {
  const found = new Map<string, string>();
  for (const task of tasks) {
    const person = task[role];
    if (person) found.set(person.id, person.name);
  }
  const sorted = [...found].sort(([, a], [, b]) => a.localeCompare(b));
  return [[NOBODY, role === "assignee" ? "No annotator" : "No reviewer"], ...sorted];
}

export function TaskToolbar({
  tasks,
  view,
  manage,
  showFilters,
  showSorting,
  onChange,
}: {
  tasks: readonly Task[];
  view: TaskView;
  manage: boolean;
  showFilters: boolean;
  showSorting: boolean;
  onChange: (patch: Partial<TaskView>) => void;
}) {
  const direction = view.descending ? "Descending" : "Ascending";
  return (
    <div className="task-toolbar">
      <input
        type="search"
        className="form-control form-control-sm"
        aria-label="Search tasks"
        placeholder="Search by name, file or title"
        value={view.search}
        onChange={(event) => onChange({ search: event.target.value })}
      />
      <Select
        label="Stage"
        all="All stages"
        value={view.stage}
        options={TASK_STAGES.map((stage) => [stage, TASK_STAGE_LABELS[stage]])}
        onChange={(stage) => onChange({ stage })}
      />
      <Select
        label="Status"
        all="All statuses"
        value={view.status}
        options={TASK_STATUSES.map((status) => [status, TASK_STATUS_LABELS[status]])}
        onChange={(status) => onChange({ status })}
      />
      {showFilters ? (
        <>
          <Select
            label="Duration"
            all="Any duration"
            value={view.duration}
            options={Object.entries(DURATION_FILTERS).map(([key, range]) => [key, range.label])}
            onChange={(duration) => onChange({ duration })}
          />
          {(["minWords", "maxWords"] as const).map((key) => {
            const label = key === "minWords" ? "Min. words" : "Max. words";
            return (
              <input
                key={key}
                type="number"
                min={0}
                className="form-control form-control-sm word-limit"
                aria-label={label}
                placeholder={label}
                value={view[key]}
                onChange={(event) => onChange({ [key]: event.target.value })}
              />
            );
          })}
          {Object.entries(PROGRESS_FILTERS).map(([key, filter]) => (
            <Select
              key={key}
              label={filter.label}
              all={filter.all}
              value={view.progress[key] ?? ""}
              options={Object.entries(filter.options)}
              onChange={(value) => onChange({ progress: { ...view.progress, [key]: value } })}
            />
          ))}
          {SCORE_COLUMNS.map(({ key, label }) => {
            const selected = view.scores[key] ?? "";
            if (!selected && !tasks.some((task) => task.scores[key])) return null;
            const name = key === "model_agreement" ? "model agreement" : `${label} confidence`;
            return (
              <Select
                key={key}
                label={name}
                all={`Any ${name}`}
                value={selected}
                options={Object.entries(CONFIDENCE_FILTERS).map(([bucket, range]) => [
                  bucket,
                  `${label} ${range.label}`,
                ])}
                onChange={(value) => onChange({ scores: { ...view.scores, [key]: value } })}
              />
            );
          })}
          {manage ? (
            <>
              <Select
                label="Annotator"
                all="All annotators"
                value={view.annotator}
                options={people(tasks, "assignee")}
                onChange={(annotator) => onChange({ annotator })}
              />
              <Select
                label="Reviewer"
                all="All reviewers"
                value={view.reviewer}
                options={people(tasks, "reviewer")}
                onChange={(reviewer) => onChange({ reviewer })}
              />
            </>
          ) : null}
          {METADATA_FILTERS.map(({ key, label, all }) => {
            const values = metadataValues(tasks, key);
            const selected = view.metadata[key] ?? "";
            if (values.length === 0 && !selected) return null;
            return (
              <Select
                key={key}
                label={label}
                all={all}
                value={selected}
                options={values.map((value) => [value, value])}
                onChange={(value) => onChange({ metadata: { ...view.metadata, [key]: value } })}
              />
            );
          })}
        </>
      ) : null}
      {showSorting ? (
        <div className="task-sort">
          <Select
            label="Sort by"
            value={view.sort}
            options={Object.entries(TASK_SORTS)
              .filter(([key, sort]) => key === view.sort || tasks.some(sort.has))
              .map(([key, sort]) => [key, `Sort: ${sort.label}`])}
            onChange={(sort) => onChange({ sort })}
          />
          <button
            type="button"
            className="icon-btn"
            title={direction}
            aria-label={`${direction}; reverse the order`}
            onClick={() => onChange({ descending: !view.descending })}
          >
            <i className={view.descending ? "bi bi-sort-down" : "bi bi-sort-up"} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
