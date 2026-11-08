import { bearer, signedInAccount } from "./auth";
import { insertMember, insertProject } from "./factories";
import type { TestApp } from "./testApp";

export async function projectWithTeam(ctx: TestApp) {
  const superAdmin = await signedInAccount(ctx, { role: "super_admin" });
  const admin = await signedInAccount(ctx, { role: "admin" });
  const annotator = await signedInAccount(ctx, { role: "annotator" });
  const project = await insertProject(ctx.db, superAdmin.user.id, { name: "Telugu interviews" });
  await insertMember(ctx.db, project.id, admin.user.id, superAdmin.user.id);
  await insertMember(ctx.db, project.id, annotator.user.id, admin.user.id);
  return {
    project,
    superAdmin: { ...superAdmin, auth: bearer(superAdmin.accessToken) },
    admin: { ...admin, auth: bearer(admin.accessToken) },
    annotator: { ...annotator, auth: bearer(annotator.accessToken) },
  };
}
