"use client";

import {
  languageCodeSchema,
  type Project,
  type ProjectSwitch,
  projectDescriptionSchema,
  projectNameSchema,
  type TagDefaults,
} from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { TagDefaultSelects } from "@/components/tagDefaultSelects";
import { TagSetsPanel } from "@/components/tagSetsPanel";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { projectsApi } from "@/lib/api/endpoints";
import { queryKeys, useProject, useTagSets } from "@/lib/queries";
import { useSession } from "@/lib/session";
import { overridesFrom } from "@/lib/tagSets";

const detailsSchema = z.object({ name: projectNameSchema, description: projectDescriptionSchema });
const languageSchema = z.object({
  defaultCodeMixLanguage: z.union([languageCodeSchema, z.literal("")]),
});

function useRefreshProject(projectId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.projects(), exact: true }),
    ]);
  };
}

function DetailsForm({ project }: { project: Project }) {
  const api = useApi();
  const toast = useToast();
  const refresh = useRefreshProject(project.id);
  const form = useForm({
    resolver: zodResolver(detailsSchema),
    defaultValues: { name: project.name, description: project.description },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { project: updated } = await projectsApi.update(api, project.id, values);
      form.reset({ name: updated.name, description: updated.description });
      await refresh();
      toast("Project details saved.", "success");
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form className="panel" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h3>Details</h3>
      <FormAlert message={errors.root?.message} />
      <Field id="name" label="Name" error={errors.name?.message}>
        <input id="name" className={inputClass(errors.name?.message)} {...form.register("name")} />
      </Field>
      <Field id="description" label="Description" error={errors.description?.message}>
        <textarea
          id="description"
          rows={3}
          className={inputClass(errors.description?.message)}
          {...form.register("description")}
        />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={isSubmitting || !isDirty}>
        Save details
      </button>
    </form>
  );
}

function LanguageForm({ project }: { project: Project }) {
  const api = useApi();
  const toast = useToast();
  const refresh = useRefreshProject(project.id);
  const form = useForm({
    resolver: zodResolver(languageSchema),
    defaultValues: { defaultCodeMixLanguage: project.defaultCodeMixLanguage ?? "" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async ({ defaultCodeMixLanguage }) => {
    try {
      const { project: updated } = await projectsApi.update(api, project.id, {
        defaultCodeMixLanguage: defaultCodeMixLanguage || null,
      });
      form.reset({ defaultCodeMixLanguage: updated.defaultCodeMixLanguage ?? "" });
      await refresh();
      toast("Code-mixing language saved.", "success");
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form className="panel" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h3>Annotation</h3>
      <FormAlert message={errors.root?.message} />
      <Field
        id="defaultCodeMixLanguage"
        label="Default code-mixing language"
        error={errors.defaultCodeMixLanguage?.message}
        hint="Language code shown first when tagging code-mixed speech, e.g. en. Leave empty for none."
      >
        <input
          id="defaultCodeMixLanguage"
          className={inputClass(errors.defaultCodeMixLanguage?.message)}
          {...form.register("defaultCodeMixLanguage")}
        />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={isSubmitting || !isDirty}>
        Save
      </button>
    </form>
  );
}

function TagDefaultsPanel({ project }: { project: Project }) {
  const api = useApi();
  const toast = useToast();
  const refresh = useRefreshProject(project.id);
  const tagSets = useTagSets(project.id);

  async function save(patch: Partial<TagDefaults>): Promise<void> {
    try {
      await projectsApi.update(api, project.id, patch);
      await refresh();
      toast("Default saved.", "success");
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <section className="panel">
      <h3>Tag defaults</h3>
      <p className="muted small">
        Suggested first when tagging, in every task that doesn&apos;t set its own. Codes come from
        the RSML tags.
      </p>
      <TagDefaultSelects
        value={project}
        tagOverrides={overridesFrom(tagSets.data?.tagSets ?? [])}
        disabled={!tagSets.data}
        onChange={(patch) => void save(patch)}
      />
    </section>
  );
}

const SWITCHES: { key: ProjectSwitch; label: string; hint: string }[] = [
  {
    key: "rsmlEnabled",
    label: "RSML",
    hint: "Off shows a plain transcript box: no preview, tags or RSML tools. Existing text is shown as stored.",
  },
  {
    key: "annotatorFilters",
    label: "Filters for annotators",
    hint: "Off leaves annotators only search, stage and status.",
  },
  {
    key: "annotatorSorting",
    label: "Table sorting for annotators",
    hint: "Off lists their tasks in the order they were added.",
  },
];

const BUTTON_SETS = [
  {
    navigation: false,
    label: "Submit, Approve and Send back",
    hint: "Shift+Enter verifies a segment and moves to the next one.",
  },
  {
    navigation: true,
    label: "Previous, Next and Save & next",
    hint: "Save & next, or Shift+Enter on the last segment, submits or approves once every segment is checked, then opens the next task. Reviewers keep Send back.",
  },
];

function SwitchesPanel({ project }: { project: Project }) {
  const api = useApi();
  const toast = useToast();
  const refresh = useRefreshProject(project.id);
  const [saving, setSaving] = useState(false);

  async function save(key: ProjectSwitch, on: boolean): Promise<void> {
    setSaving(true);
    try {
      await projectsApi.update(api, project.id, { [key]: on });
      await refresh();
      toast("Setting saved.", "success");
    } catch (error) {
      toast(errorMessage(error), "error");
    }
    setSaving(false);
  }

  return (
    <section className="panel">
      <h3>Features</h3>
      <p className="muted small">Admins and reviewers always have filters and sorting.</p>
      {SWITCHES.map(({ key, label, hint }) => (
        <div key={key} className="form-check form-switch mb-2">
          <input
            id={key}
            className="form-check-input"
            type="checkbox"
            role="switch"
            checked={project[key]}
            disabled={saving}
            onChange={(event) => void save(key, event.target.checked)}
          />
          <label className="form-check-label" htmlFor={key}>
            {label}
          </label>
          <div className="small muted">{hint}</div>
        </div>
      ))}
      <fieldset className="mt-3" disabled={saving}>
        <legend className="fs-6 fw-semibold">Task buttons, for everyone</legend>
        {BUTTON_SETS.map(({ navigation, label, hint }) => (
          <div key={label} className="form-check mb-2">
            <input
              id={`buttons-${navigation}`}
              className="form-check-input"
              type="radio"
              name="buttons"
              checked={project.navigationButtons === navigation}
              onChange={() => void save("navigationButtons", navigation)}
            />
            <label className="form-check-label" htmlFor={`buttons-${navigation}`}>
              {label}
            </label>
            <div className="small muted">{hint}</div>
          </div>
        ))}
      </fieldset>
    </section>
  );
}

function DangerZone({ project }: { project: Project }) {
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    const typed = window.prompt(
      `This deletes “${project.name}”, all ${project.taskCounts.total} tasks and their audio. Type the project name to confirm.`,
    );
    if (typed !== project.name) return;
    setDeleting(true);
    try {
      await projectsApi.remove(api, project.id);
      queryClient.removeQueries({ queryKey: queryKeys.project(project.id) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects(), exact: true });
      toast(`Deleted “${project.name}”.`, "success");
      router.replace("/projects");
    } catch (error) {
      toast(errorMessage(error), "error");
      setDeleting(false);
    }
  }

  return (
    <div className="panel danger-panel">
      <h3>Delete project</h3>
      <p className="small muted">Removes every task and its audio. This can't be undone.</p>
      <button
        type="button"
        className="btn btn-outline-danger"
        disabled={deleting}
        onClick={() => void handleDelete()}
      >
        Delete project
      </button>
    </div>
  );
}

export default function ProjectSettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { session } = useSession();
  const query = useProject(projectId);
  if (!query.data) return <LoadingScreen />;

  const { project } = query.data;
  const isSuperAdmin = session.status === "signedIn" && session.user.role === "super_admin";
  if (project.access !== "manage") {
    return <div className="panel empty-state">Only project admins can change settings.</div>;
  }

  return (
    <div className="settings-stack">
      {isSuperAdmin ? <DetailsForm project={project} /> : null}
      <SwitchesPanel project={project} />
      {project.rsmlEnabled ? (
        <>
          <LanguageForm project={project} />
          <TagDefaultsPanel project={project} />
          <section className="panel">
            <h3>RSML tags</h3>
            <p className="muted small">
              The tag vocabulary the RSML editor autocompletes and validates against, for every task
              in this project. Changes reach open editors straight away.
            </p>
            <TagSetsPanel projectId={project.id} editable />
          </section>
        </>
      ) : null}
      {isSuperAdmin ? <DangerZone project={project} /> : null}
    </div>
  );
}
