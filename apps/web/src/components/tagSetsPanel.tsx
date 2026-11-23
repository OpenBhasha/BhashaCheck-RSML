"use client";

import {
  type AddTagEntryRequest,
  addTagEntryRequestSchema,
  type TagSet,
  type TagSetCategory,
  type TagSetsResponse,
  type TaskDetailResponse,
} from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { errorMessage } from "@/components/forms";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { tagSetsApi } from "@/lib/api/endpoints";
import { queryKeys, useTagSets } from "@/lib/queries";
import { overridesFrom } from "@/lib/tagSets";

const CATEGORY_META: Record<TagSetCategory, { label: string; hint: string }> = {
  hesitations: { label: "Hesitations", hint: "Isolated fillers — type @name while annotating." },
  isolatedParalinguistics: {
    label: "Paralinguistics (isolated)",
    hint: "Isolated sounds, e.g. laughter, cough — type @name.",
  },
  isolatedOther: {
    label: "Other isolated tags",
    hint: "e.g. silence, unintelligible — type @name.",
  },
  disfluencySpans: {
    label: "Disfluency spans",
    hint: "Wrapped around speech as @name-start ... @name-end.",
  },
  paralinguisticSpans: {
    label: "Paralinguistic spans",
    hint: "Wrapped around speech as @name-start ... @name-end.",
  },
  prosodySpans: {
    label: "Prosody spans",
    hint: "Wrapped around speech as @name-start ... @name-end.",
  },
  entities: { label: "Entity types", hint: "Tagged as #CODE[text](normalized)." },
  languages: { label: "Languages", hint: "Tagged as !code[text](gloss) for code-mixed spans." },
  dialects: {
    label: "Dialects",
    hint: "Tagged as $$CODE[text](normalized) for dialect-specific phrasing.",
  },
  domains: {
    label: "Domains",
    hint: "Tagged as !!CODE[text](normalized) for domain/register-specific terms.",
  },
  accents: {
    label: "Accents",
    hint: "Tagged as $ID[text](normalized) for accent-specific phrasing. Offered when you type $ in the editor.",
  },
};

type Change = (request: Promise<TagSetsResponse>) => Promise<boolean>;

function useApplyChange(projectId: string): Change {
  const toast = useToast();
  const queryClient = useQueryClient();
  return async (request) => {
    try {
      const response = await request;
      queryClient.setQueryData(queryKeys.tagSets(projectId), response);
      const tagOverrides = overridesFrom(response.tagSets);
      queryClient.setQueriesData<TaskDetailResponse>({ queryKey: ["tasks"] }, (detail) =>
        detail?.project.id === projectId
          ? { ...detail, project: { ...detail.project, tagOverrides } }
          : detail,
      );
      return true;
    } catch (error) {
      toast(errorMessage(error), "error");
      return false;
    }
  };
}

function AddEntryForm({
  isMap,
  onAdd,
}: {
  isMap: boolean;
  onAdd: (input: AddTagEntryRequest) => Promise<boolean>;
}) {
  const form = useForm({
    resolver: zodResolver(addTagEntryRequestSchema),
    defaultValues: { value: "", label: "" },
  });
  const submit = form.handleSubmit(async (input) => {
    if (await onAdd(input)) form.reset();
  });
  return (
    <form
      className={`rsml-add-row${isMap ? " rsml-add-row-map" : ""}`}
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <input
        className={`form-control form-control-sm${isMap ? " rsml-add-code" : ""}`}
        placeholder={isMap ? "code" : "add tag name"}
        aria-label={isMap ? "Code" : "Tag name"}
        {...form.register("value")}
      />
      {isMap ? (
        <input
          className="form-control form-control-sm rsml-add-label"
          placeholder="label"
          aria-label="Label"
          {...form.register("label")}
        />
      ) : null}
      <button type="submit" className="btn btn-sm btn-outline-secondary">
        Add
      </button>
    </form>
  );
}

function Entries({
  set,
  editable,
  onRemove,
}: {
  set: TagSet;
  editable: boolean;
  onRemove: (value: string) => void;
}) {
  if (set.kind === "list") {
    return (
      <div className="rsml-chips">
        {set.tags.map((tag) => (
          <span key={tag} className="rsml-chip">
            {tag}
            {editable ? (
              <button type="button" aria-label={`Remove ${tag}`} onClick={() => onRemove(tag)}>
                &times;
              </button>
            ) : null}
          </span>
        ))}
        {set.tags.length === 0 ? (
          <span className="rsml-cat-empty muted small">
            None — every @tag of this kind will show as unrecognized.
          </span>
        ) : null}
      </div>
    );
  }
  const codes = Object.keys(set.legend).sort();
  return (
    <div className="rsml-map-rows">
      {codes.map((code) => (
        <div key={code} className="rsml-map-row">
          <code className="rsml-map-code">{code}</code>
          <span className="rsml-map-label">{set.legend[code]}</span>
          {editable ? (
            <button type="button" aria-label={`Remove ${code}`} onClick={() => onRemove(code)}>
              &times;
            </button>
          ) : null}
        </div>
      ))}
      {codes.length === 0 ? <p className="rsml-cat-empty muted small">None configured.</p> : null}
    </div>
  );
}

function TagCategory({
  projectId,
  set,
  editable,
}: {
  projectId: string;
  set: TagSet;
  editable: boolean;
}) {
  const api = useApi();
  const toast = useToast();
  const applyChange = useApplyChange(projectId);
  const [busy, setBusy] = useState(false);
  const meta = CATEGORY_META[set.category];
  const count = set.kind === "list" ? set.tags.length : Object.keys(set.legend).length;

  async function run(work: () => Promise<boolean>): Promise<boolean> {
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  }

  const add = (input: AddTagEntryRequest) =>
    run(() => applyChange(tagSetsApi.add(api, projectId, set.category, input)));

  const remove = (value: string) =>
    void run(async () => {
      try {
        const usage = await tagSetsApi.usage(api, projectId, set.category, value);
        const question = `“${value}” is used in ${usage.segments} segment${usage.segments === 1 ? "" : "s"} across ${usage.tasks} task${usage.tasks === 1 ? "" : "s"}. Those tags will show as unrecognized. Remove it anyway?`;
        if (usage.segments > 0 && !window.confirm(question)) return false;
      } catch (error) {
        toast(errorMessage(error), "error");
        return false;
      }
      return applyChange(tagSetsApi.remove(api, projectId, set.category, value));
    });

  const reset = () => void run(() => applyChange(tagSetsApi.reset(api, projectId, set.category)));

  return (
    <details className="rsml-cat" aria-busy={busy}>
      <summary>
        {meta.label} <span className="rsml-cat-count">{count}</span>
      </summary>
      <p className="rsml-cat-hint muted small">{meta.hint}</p>
      <Entries set={set} editable={editable && !busy} onRemove={remove} />
      {editable ? <AddEntryForm isMap={set.kind === "map"} onAdd={add} /> : null}
      {editable && set.customized ? (
        <button
          type="button"
          className="btn btn-sm btn-link rsml-reset"
          disabled={busy}
          onClick={reset}
        >
          Reset to defaults
        </button>
      ) : null}
    </details>
  );
}

export function TagSetsPanel({ projectId, editable }: { projectId: string; editable: boolean }) {
  const query = useTagSets(projectId);
  if (query.isPending) return <p className="muted small">Loading tags…</p>;
  if (query.isError) return <div className="alert alert-danger">{errorMessage(query.error)}</div>;
  return (
    <div>
      {query.data.tagSets.map((set) => (
        <TagCategory key={set.category} projectId={projectId} set={set} editable={editable} />
      ))}
    </div>
  );
}
