import { bearer, signedInAccount } from "./auth";
import { insertMember, insertProject } from "./factories";
import type { TestApp } from "./testApp";

export async function projectWithTeam(ctx: TestApp) {
  const superAdmin = await signedInAccount(ctx, { role: "super_admin" });
  const admin = await signedInAccount(ctx, { role: "admin" });
  const annotator = await signedInAccount(ctx, { role: "annotator" });
  const reviewer = await signedInAccount(ctx, { role: "annotator" });
  const project = await insertProject(ctx.db, superAdmin.user.id, { name: "Telugu interviews" });
  const projectId = project.id;
  await insertMember(ctx.db, {
    projectId,
    userId: admin.user.id,
    role: "admin",
    addedBy: superAdmin.user.id,
  });
  await insertMember(ctx.db, {
    projectId,
    userId: annotator.user.id,
    role: "annotator",
    addedBy: admin.user.id,
  });
  await insertMember(ctx.db, {
    projectId,
    userId: reviewer.user.id,
    role: "reviewer",
    addedBy: admin.user.id,
  });
  return {
    project,
    superAdmin: { ...superAdmin, auth: bearer(superAdmin.accessToken) },
    admin: { ...admin, auth: bearer(admin.accessToken) },
    annotator: { ...annotator, auth: bearer(annotator.accessToken) },
    reviewer: { ...reviewer, auth: bearer(reviewer.accessToken) },
  };
}
