import { type FocusEvent, Fragment, type KeyboardEvent, useRef } from "react";
import { joinTime, pad, splitTime } from "./time";

const FIELDS = [
  { key: "h", label: "hours", max: 99, width: 1, className: undefined },
  { key: "m", label: "minutes", max: 59, width: 2, className: undefined },
  { key: "s", label: "seconds", max: 59, width: 2, className: undefined },
  { key: "ms", label: "milliseconds", max: 999, width: 3, className: "ms" },
] as const;

const SEPARATORS = ["", ":", ":", "."] as const;

function readNumber(input: HTMLInputElement | undefined): number {
  const value = Number.parseInt(input?.value ?? "0", 10);
  return Number.isFinite(value) ? value : 0;
}

export function TimeField({
  valueMs,
  edge,
  disabled,
  onCommit,
}: {
  valueMs: number;
  edge: "start" | "end";
  disabled: boolean;
  onCommit: (ms: number) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const parts = splitTime(valueMs);

  function commit(): void {
    const inputs = [...(groupRef.current?.querySelectorAll("input") ?? [])];
    const [h, m, s, ms] = inputs;
    const next = joinTime({
      h: readNumber(h),
      m: readNumber(m),
      s: readNumber(s),
      ms: readNumber(ms),
    });
    if (next !== valueMs) onCommit(next);
  }

  function onBlur(event: FocusEvent<HTMLDivElement>): void {
    if (!event.currentTarget.contains(event.relatedTarget)) commit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Enter") commit();
  }

  return (
    <div
      ref={groupRef}
      className="time-group"
      data-edge={edge}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    >
      {FIELDS.map((field, index) => (
        <Fragment key={field.key}>
          {SEPARATORS[index] ? <span>{SEPARATORS[index]}</span> : null}
          <input
            type="number"
            min={0}
            max={field.max}
            className={field.className}
            aria-label={`${edge} ${field.label}`}
            defaultValue={pad(parts[field.key], field.width)}
            disabled={disabled}
          />
        </Fragment>
      ))}
    </div>
  );
}
