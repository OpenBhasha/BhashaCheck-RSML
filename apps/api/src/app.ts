import {
  accountAccessRoutes,
  passwordResetRoutes,
} from "./modules/accountAccess/accountAccess.routes";
import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Config } from "./config/env";
import type { Db } from "./db/client";
import { requireAuth } from "./http/middleware/auth";
import { errorHandler } from "./http/middleware/errorHandler";
import { notFound } from "./http/middleware/notFound";
import type { Logger } from "./lib/logger";
import { authRoutes } from "./modules/auth/auth.routes";
import { editorRoutes } from "./modules/editor/editor.routes";
import { metaRoutes } from "./modules/meta/meta.routes";
import { preferencesRoutes } from "./modules/preferences/preferences.routes";
import { progressRoutes, projectProgressRoutes } from "./modules/progress/progress.routes";
import { projectRoutes } from "./modules/projects/projects.routes";
import { revisionRoutes } from "./modules/revisions/revisions.routes";
import { segmentRoutes } from "./modules/segments/segments.routes";
import { sharingRoutes } from "./modules/sharing/sharing.routes";
import { speakerRoutes } from "./modules/speakers/speakers.routes";
import { tagSetRoutes } from "./modules/tagSets/tagSets.routes";
import {
  createTaskBody,
  PROJECT_TASKS_PATH,
  projectTaskRoutes,
  taskRoutes,
} from "./modules/tasks/tasks.routes";
import { taskViewerRoutes } from "./modules/taskViewers/taskViewers.routes";
import {
  TRANSCRIPT_IMPORT_PATH,
  transcriptImportBody,
  transcriptImportRoutes,
} from "./modules/transcriptImport/transcriptImport.routes";
import { transcriptRoutes } from "./modules/transcripts/transcripts.routes";
import { meRoutes, userAdminRoutes } from "./modules/users/users.routes";
import { workflowRoutes } from "./modules/workflow/workflow.routes";
import type { Services } from "./services";

export type AppConfig = Pick<Config, "webOrigin" | "trustProxyHops" | "auth">;

export type AppDeps = {
  config: AppConfig;
  db: Db;
  logger: Logger;
  services: Services;
};

export function createApp({ config, db, logger, services }: AppDeps): Express {
  const app = express();
  app.set("trust proxy", config.trustProxyHops);

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(`/api/v1/tasks/:taskId${TRANSCRIPT_IMPORT_PATH}`, transcriptImportBody);
  app.use(`/api/v1/projects/:projectId${PROJECT_TASKS_PATH}`, createTaskBody);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const authenticate = requireAuth(services.users, services.tokens, services.accounts);
  const api = express.Router();
  api.use(metaRoutes(db));
  api.use(
    "/auth/password-reset",
    passwordResetRoutes({ accounts: services.accounts, config: config.auth }),
  );
  api.use("/auth", authRoutes({ auth: services.auth, authenticate, config: config.auth }));
  api.use(
    "/me/preferences",
    preferencesRoutes({ preferences: services.preferences, authenticate }),
  );
  api.use("/me", meRoutes({ users: services.users, authenticate, config: config.auth }));
  api.use(
    "/users",
    accountAccessRoutes({ accounts: services.accounts, authenticate, config: config.auth }),
  );
  api.use("/users", userAdminRoutes({ users: services.users, authenticate }));
  api.use("/progress", progressRoutes({ progress: services.progress, authenticate }));
  api.use(
    "/projects",
    projectRoutes({
      projects: services.projects,
      authenticate,
      nested: [
        projectTaskRoutes({ tasks: services.tasks, transcriptImport: services.transcriptImport }),
        tagSetRoutes({ tagSets: services.tagSets }),
        projectProgressRoutes({ progress: services.progress }),
      ],
    }),
  );
  api.use(
    "/tasks",
    taskRoutes({
      tasks: services.tasks,
      editSessions: services.editSessions,
      authenticate,
      nested: [
        taskViewerRoutes({ taskViewers: services.taskViewers }),
        sharingRoutes({ sharing: services.sharing, taskViewers: services.taskViewers }),
        editorRoutes({ editor: services.editor }),
        workflowRoutes({ workflow: services.workflow }),
        speakerRoutes({ speakers: services.speakers, editSessions: services.editSessions }),
        segmentRoutes({ segments: services.segments, editSessions: services.editSessions }),
        revisionRoutes({ revisions: services.revisions }),
        transcriptImportRoutes({
          transcriptImport: services.transcriptImport,
          editSessions: services.editSessions,
        }),
        transcriptRoutes({
          transcripts: services.transcripts,
          editSessions: services.editSessions,
        }),
      ],
    }),
  );
  app.use("/api/v1", api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
