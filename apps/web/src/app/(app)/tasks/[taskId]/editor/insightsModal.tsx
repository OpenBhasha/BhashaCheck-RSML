import type { Segment, TagOverrides } from "@bhashacheck/contracts";
import { useMemo } from "react";
import { EditorModal } from "./editorModal";
import { computeInsights, type InsightCategory } from "./insights";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function Bar({ width }: { width: number }) {
  return (
    <span className="insight-bar-track">
      <span className="insight-bar-fill" style={{ width: `${width}%` }} />
    </span>
  );
}

function Rows({ category }: { category: InsightCategory }) {
  if (category.total === 0) {
    return <p className="rsml-cat-empty muted small">None tagged yet.</p>;
  }
  if (category.entries === null) {
    return (
      <div className="insight-row">
        <span className="insight-row-name">Occurrences</span>
        <Bar width={100} />
        <span className="insight-row-count">{category.total}</span>
      </div>
    );
  }
  const max = category.entries[0]?.count ?? 1;
  return category.entries.map((entry) => (
    <div key={entry.code} className="insight-row">
      <span className="insight-row-name">
        <code className="rsml-map-code">{entry.code}</code>{" "}
        {entry.label ? <span className="rsml-map-label">{entry.label}</span> : null}
      </span>
      <Bar width={Math.max(4, Math.round((entry.count / max) * 100))} />
      <span className="insight-row-count">{entry.count}</span>
    </div>
  ));
}

export function InsightsModal({
  segments,
  tagOverrides,
  onClose,
}: {
  segments: readonly Segment[];
  tagOverrides: TagOverrides;
  onClose: () => void;
}) {
  const insights = useMemo(
    () =>
      computeInsights(
        segments.map((segment) => segment.rsml),
        tagOverrides,
      ),
    [segments, tagOverrides],
  );
  const scope = plural(insights.totalSegments, "segment");

  return (
    <EditorModal title="Insights" className="insights-modal" onClose={onClose}>
      <p className="insight-summary muted small">
        {insights.total
          ? `${plural(insights.total, "tagged occurrence")} across ${insights.taggedSegments} of ${scope}.`
          : `No RSML tags found yet across ${scope}.`}
      </p>
      {insights.categories.map((category) => (
        <details key={category.key} className="rsml-cat insight-cat" open={category.total > 0}>
          <summary>
            {category.label} <span className="rsml-cat-count">{category.total}</span>
          </summary>
          <div className="insight-rows">
            <Rows category={category} />
          </div>
        </details>
      ))}
    </EditorModal>
  );
}
