import {
  type AccountAccessService,
  createAccountAccessService,
} from "./modules/accountAccess/accountAccess.service";
import type { AuthConfig, MediaConfig, StorageConfig } from "./config/env";
import type { Db } from "./db/client";
import type { Logger } from "./lib/logger";
import { createPasswordHasher, type PasswordHasher } from "./lib/passwords";
import type { ObjectStorage } from "./lib/storage";
import { type AccessService, createAccessService } from "./modules/access/access.service";
import { type AuthService, createAuthService } from "./modules/auth/auth.service";
import { createSessionService, type SessionService } from "./modules/auth/auth.sessions";
import { createTokenSigner, type TokenSigner } from "./modules/auth/auth.tokens";
import { createEditorService, type EditorService } from "./modules/editor/editor.service";
import {
  createEditSessionsService,
  type EditSessionsService,
} from "./modules/editSessions/editSessions.service";
import {
  createPreferencesService,
  type PreferencesService,
} from "./modules/preferences/preferences.service";
import { createProgressService, type ProgressService } from "./modules/progress/progress.service";
import { createProjectsService, type ProjectsService } from "./modules/projects/projects.service";
import {
  createRevisionsService,
  type RevisionsService,
} from "./modules/revisions/revisions.service";
import { createSegmentsService, type SegmentsService } from "./modules/segments/segments.service";
import { createSpeakersService, type SpeakersService } from "./modules/speakers/speakers.service";
import { createTagSetsService, type TagSetsService } from "./modules/tagSets/tagSets.service";
import { createTasksService, type TasksService } from "./modules/tasks/tasks.service";
import { createSharingService, type SharingService } from "./modules/sharing/sharing.service";
import {
  createTaskViewersService,
  type TaskViewersService,
} from "./modules/taskViewers/taskViewers.service";
import {
  createTranscriptImportService,
  type TranscriptImportService,
} from "./modules/transcriptImport/transcriptImport.service";
import {
  createTranscriptsService,
  type TranscriptsService,
} from "./modules/transcripts/transcripts.service";
import { createUsersService, type UsersService } from "./modules/users/users.service";
import {
  createWaveformsService,
  type WaveformsService,
} from "./modules/waveforms/waveforms.service";
import { createWorkflowService, type WorkflowService } from "./modules/workflow/workflow.service";

export type Services = {
  accounts: AccountAccessService;
  passwords: PasswordHasher;
  tokens: TokenSigner;
  sessions: SessionService;
  users: UsersService;
  auth: AuthService;
  preferences: PreferencesService;
  access: AccessService;
  progress: ProgressService;
  tasks: TasksService;
  taskViewers: TaskViewersService;
  sharing: SharingService;
  projects: ProjectsService;
  revisions: RevisionsService;
  segments: SegmentsService;
  speakers: SpeakersService;
  editor: EditorService;
  editSessions: EditSessionsService;
  tagSets: TagSetsService;
  transcripts: TranscriptsService;
  transcriptImport: TranscriptImportService;
  waveforms: WaveformsService;
  workflow: WorkflowService;
};

export type ServiceDeps = {
  db: Db;
  storage: ObjectStorage;
  logger: Logger;
  auth: AuthConfig;
  storageConfig: StorageConfig;
  media: MediaConfig;
};

export function createServices({
  db,
  storage,
  logger,
  auth,
  storageConfig,
  media,
}: ServiceDeps): Services {
  const passwords = createPasswordHasher(auth.bcryptRounds);
  const tokens = createTokenSigner(auth);
  const sessions = createSessionService({ db, tokens });
  const users = createUsersService({ db, passwords, sessions });
  const access = createAccessService({ db });
  const tagSets = createTagSetsService({ db });
  const transcripts = createTranscriptsService({ db, storage, tagSets });
  const waveforms = createWaveformsService({ storage, media, logger });
  const tasks = createTasksService({
    db,
    storage,
    storageConfig,
    access,
    transcripts,
    waveforms,
    logger,
  });
  const taskViewers = createTaskViewersService({ db });
  const projects = createProjectsService({
    db,
    access,
    tasks,
    transcripts,
    taskViewers,
    storage,
    logger,
  });
  const revisions = createRevisionsService({ db });
  const segments = createSegmentsService({ db, tasks, revisions });
  const speakers = createSpeakersService({ db, tasks, segments });
  const editSessions = createEditSessionsService({
    db,
    tasks,
    projects,
    speakers,
    segments,
    transcripts,
    users,
    logger,
  });
  const accounts = createAccountAccessService({
    db,
    users,
    access,
    sessions,
    tokens,
    passwords,
    logger,
  });
  const workflow = createWorkflowService({
    db,
    tasks,
    projects,
    speakers,
    segments,
    transcripts,
    editSessions,
    logger,
  });
  return {
    accounts,
    passwords,
    tokens,
    sessions,
    users,
    auth: createAuthService({ users, sessions, passwords, tokens }),
    preferences: createPreferencesService({ db }),
    access,
    progress: createProgressService({ db, access }),
    tasks,
    taskViewers,
    projects,
    revisions,
    segments,
    speakers,
    editSessions,
    editor: createEditorService({ tasks, projects, speakers, segments, transcripts }),
    tagSets,
    transcripts,
    transcriptImport: createTranscriptImportService({
      db,
      tasks,
      projects,
      speakers,
      segments,
      tagSets,
      transcripts,
      logger,
    }),
    waveforms,
    workflow,
    sharing: createSharingService({ db, tasks, projects, workflow, taskViewers }),
  };
}
