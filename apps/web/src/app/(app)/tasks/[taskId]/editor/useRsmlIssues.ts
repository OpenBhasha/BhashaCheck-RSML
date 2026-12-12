import type { Segment, TagOverrides } from "@bhashacheck/contracts";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useMemo } from "react";
import { collectIssues, type IssueHits, loadAnnotator } from "@/lib/rsml";
import { vocabularyOf } from "@/lib/tagSets";

export function useRsmlIssues(
  segments: readonly Segment[],
  tagOverrides: TagOverrides,
): IssueHits | null {
  const { data: Annotator } = useQuery({
    queryKey: ["rsml-script"],
    queryFn: loadAnnotator,
    staleTime: Infinity,
    retry: false,
  });
  const latest = useDeferredValue(segments);
  return useMemo(
    () => (Annotator ? collectIssues(Annotator, vocabularyOf(tagOverrides), latest) : null),
    [Annotator, tagOverrides, latest],
  );
}
