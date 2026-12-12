import {
  apiErrorSchema,
  RSML_TAG_CATEGORIES,
  type TagSet,
  tagSetsResponseSchema,
  tagUsageResponseSchema,
} from "@bhashacheck/contracts";
import { CATEGORIES, DEFAULT_HESITATIONS } from "@bhashacheck/rsml-format";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { signedInAccount } from "../helpers/auth";
import { assignedTask, editorClient } from "../helpers/editor";
import { projectWithTeam } from "../helpers/scenario";
import { type TestApp, useTestApp } from "../helpers/testApp";

const testApp = useTestApp();

function tagSetsClient(ctx: TestApp, auth: string, projectId: string) {
  const base = `/api/v1/projects/${projectId}/tag-sets`;
  const sets = (res: request.Response) => tagSetsResponseSchema.parse(res.body).tagSets;
  return {
    list: async () => sets(await request(ctx.app).get(base).set("Authorization", auth).expect(200)),
    add: (category: string, value: string, label?: string) =>
      request(ctx.app)
        .post(`${base}/${category}/entries`)
        .set("Authorization", auth)
        .send({ value, ...(label === undefined ? {} : { label }) }),
    remove: (category: string, value: string) =>
      request(ctx.app)
        .delete(`${base}/${category}/entries/${encodeURIComponent(value)}`)
        .set("Authorization", auth),
    reset: (category: string) =>
      request(ctx.app).post(`${base}/${category}/reset`).set("Authorization", auth),
    usage: (category: string, value: string) =>
      request(ctx.app)
        .get(`${base}/${category}/entries/${encodeURIComponent(value)}/usage`)
        .set("Authorization", auth),
    sets,
  };
}

function find(tagSets: TagSet[], category: string): TagSet {
  const set = tagSets.find((candidate) => candidate.category === category);
  if (!set) throw new Error(`no ${category} tag set`);
  return set;
}

function tags(set: TagSet): string[] {
  return set.kind === "list" ? set.tags : Object.keys(set.legend);
}

describe("project tag sets", () => {
  it("lists rsml's categories with its defaults, plus accents", async () => {
    const ctx = testApp();
    const { project, annotator } = await projectWithTeam(ctx);
    const tagSets = await tagSetsClient(ctx, annotator.auth, project.id).list();

    expect(RSML_TAG_CATEGORIES).toEqual(CATEGORIES);
    expect(tagSets.map((set) => set.category)).toEqual([...RSML_TAG_CATEGORIES, "accents"]);
    expect(find(tagSets, "hesitations")).toEqual({
      category: "hesitations",
      kind: "list",
      customized: false,
      tags: DEFAULT_HESITATIONS,
    });
    expect(find(tagSets, "accents")).toEqual({
      category: "accents",
      kind: "map",
      customized: false,
      legend: {},
    });
  });

  it("adds entries with rsml's rules and marks the category customised", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const client = tagSetsClient(ctx, admin.auth, project.id);

    const added = client.sets(await client.add("hesitations", "mm-hmm").expect(200));
    const hesitations = find(added, "hesitations");
    expect(hesitations.customized).toBe(true);
    expect(tags(hesitations)).toContain("@mm-hmm");
    expect(tags(hesitations)).toHaveLength(DEFAULT_HESITATIONS.length + 1);

    const languages = find(client.sets(await client.add("languages", "FR", "French")), "languages");
    expect(languages.kind === "map" && languages.legend.fr).toBe("French");
  });

  it("rejects what rsml rejects, with its message", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const client = tagSetsClient(ctx, admin.auth, project.id);

    const conflict = await client.add("hesitations", "laughter");
    expect(conflict.status).toBe(422);
    expect(apiErrorSchema.parse(conflict.body).error.message).toContain(
      "already registered as a paralinguistic tag",
    );
    expect((await client.add("entities", "my code", "Bad")).status).toBe(422);
    expect((await client.add("entities", "2W")).status).toBe(422);
    expect((await client.add("disfluencySpans", "false start")).status).toBe(422);
    expect((await client.add("languages", "en", "two\nlines")).status).toBe(400);
    expect((await client.add("unknown", "x")).status).toBe(400);
  });

  it("validates accent ids instead of silently changing them", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const client = tagSetsClient(ctx, admin.auth, project.id);

    const bad = await client.add("accents", "my id", "Mine");
    expect(bad.status).toBe(422);
    expect(apiErrorSchema.parse(bad.body).error.message).toContain("Invalid accent id");
    const accents = find(client.sets(await client.add("accents", "east", "")), "accents");
    expect(accents.kind === "map" && accents.legend).toEqual({ east: "east" });
  });

  it("removes entries and resets a category to rsml's defaults", async () => {
    const ctx = testApp();
    const { project, admin } = await projectWithTeam(ctx);
    const client = tagSetsClient(ctx, admin.auth, project.id);

    const removed = client.sets(await client.remove("hesitations", "@umm").expect(200));
    expect(tags(find(removed, "hesitations"))).not.toContain("@umm");
    await client.remove("hesitations", "@umm").expect(404);
    await client.remove("accents", "nope").expect(404);

    const reset = client.sets(await client.reset("hesitations").expect(200));
    expect(find(reset, "hesitations")).toMatchObject({
      customized: false,
      tags: DEFAULT_HESITATIONS,
    });
  });

  it("lets project members read tag sets but only admins change them", async () => {
    const ctx = testApp();
    const { project, annotator, reviewer, superAdmin } = await projectWithTeam(ctx);
    const outsider = await signedInAccount(ctx, { role: "annotator" });

    await tagSetsClient(ctx, reviewer.auth, project.id).list();
    expect(
      (await tagSetsClient(ctx, annotator.auth, project.id).add("hesitations", "x")).status,
    ).toBe(403);
    expect((await tagSetsClient(ctx, reviewer.auth, project.id).reset("hesitations")).status).toBe(
      403,
    );
    await request(ctx.app)
      .get(`/api/v1/projects/${project.id}/tag-sets`)
      .set("Authorization", `Bearer ${outsider.accessToken}`)
      .expect(404);
    await tagSetsClient(ctx, superAdmin.auth, project.id)
      .add("dialects", "TG", "Telangana")
      .expect(200);
  });

  it("reports how many segments and tasks use a tag before it's removed", async () => {
    const ctx = testApp();
    const { project, admin, annotator, task } = await assignedTask(ctx);
    const editor = editorClient(ctx, annotator.auth, task.id);
    const first = await editor.addSegment({ startMs: 0, endMs: 1000 });
    const second = await editor.addSegment({ startMs: 1000, endMs: 2000 });
    await editor.editSegment(first.id, { rsml: "@umm yes @umm !EN[office](office)" });
    await editor.editSegment(second.id, { rsml: "@ummm no @filler-start uh @filler-end" });
    const client = tagSetsClient(ctx, admin.auth, project.id);
    const usage = async (category: string, value: string) =>
      tagUsageResponseSchema.parse((await client.usage(category, value).expect(200)).body);

    expect(await usage("hesitations", "@umm")).toEqual({ segments: 1, tasks: 1 });
    expect(await usage("languages", "en")).toEqual({ segments: 1, tasks: 1 });
    expect(await usage("disfluencySpans", "filler")).toEqual({ segments: 1, tasks: 1 });
    expect(await usage("entities", "PER")).toEqual({ segments: 0, tasks: 0 });
  });
});
