"use client";

import { createProjectRequestSchema, type Project } from "@bhashacheck/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { errorMessage, Field, FormAlert, inputClass } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { useApi } from "@/lib/api/context";
import { projectsApi } from "@/lib/api/endpoints";
import { queryKeys, useProjects } from "@/lib/queries";
import { useSession } from "@/lib/session";

function NewProjectForm({ onClose }: { onClose: () => void }) {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(createProjectRequestSchema),
    defaultValues: { name: "", description: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { project } = await projectsApi.create(api, values);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
      router.push(`/projects/${project.id}`);
    } catch (error) {
      form.setError("root", { message: errorMessage(error) });
    }
  });

  return (
    <form className="panel mb-3" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h3>New project</h3>
      <FormAlert message={errors.root?.message} />
      <Field id="name" label="Name" error={errors.name?.message}>
        <input id="name" className={inputClass(errors.name?.message)} {...form.register("name")} />
      </Field>
      <Field id="description" label="Description" error={errors.description?.message}>
        <textarea
          id="description"
          rows={2}
          className={inputClass(errors.description?.message)}
          {...form.register("description")}
        />
      </Field>
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
          Create project
        </button>
        <button type="button" className="btn btn-outline-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const { taskCounts } = project;
  return (
    <Link href={`/projects/${project.id}`} className="project-card">
      <div className="project-card-name">{project.name}</div>
      {project.description ? <div className="project-card-desc">{project.description}</div> : null}
      <div className="project-card-stats">
        <span>
          <strong>{taskCounts.total}</strong> tasks
        </span>
        <span>
          <strong>{taskCounts.inProgress}</strong> in progress
        </span>
        <span>
          <strong>{taskCounts.inVerification}</strong> in verification
        </span>
        <span>
          <strong>{taskCounts.completed}</strong> completed
        </span>
      </div>
    </Link>
  );
}

export default function ProjectsPage() {
  const { session } = useSession();
  const projects = useProjects();
  const [creating, setCreating] = useState(false);
  const isSuperAdmin = session.status === "signedIn" && session.user.role === "super_admin";

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <h2>Projects</h2>
          <p>{isSuperAdmin ? "Every project in BhashaCheck." : "Projects you're a member of."}</p>
        </div>
        {isSuperAdmin && !creating ? (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <i className="bi bi-plus-lg me-1" aria-hidden="true" />
            New project
          </button>
        ) : null}
      </div>
      {creating ? <NewProjectForm onClose={() => setCreating(false)} /> : null}
      {projects.isPending ? <LoadingScreen label="Loading projects…" /> : null}
      {projects.isError ? (
        <div className="alert alert-danger">{errorMessage(projects.error)}</div>
      ) : null}
      {projects.data && projects.data.projects.length === 0 ? (
        <div className="panel empty-state">
          <i className="bi bi-folder2-open" aria-hidden="true" />
          {isSuperAdmin
            ? "No projects yet. Create the first one."
            : "You haven't been added to a project yet."}
        </div>
      ) : null}
      {projects.data && projects.data.projects.length > 0 ? (
        <div className="project-grid">
          {projects.data.projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
