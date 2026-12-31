# BhashaCheck Full-Stack — Backend Design (v2)

Working source of truth for the backend. Every design choice references its entry in `docs/decisions.md` (D-NNN). Items marked **(proposed)** are Claude's defaults awaiting the owner; **(open)** items still need a decision. Changing this file is a design decision.

v2 replaces the single-user "projects" model of v1 (22 October 2026, `../docs/BhashaCheck-System-Design.pdf`) with **projects → tasks → annotators** on PostgreSQL (D-019 to D-030). The reference spreadsheet `../RSML_Annotation_Platform_System_Design.xlsx` informed roles, approval, revisions and auth; its corpus/CSV features are still open (D-031).

---

## 1. What the system does

An organisation annotates speech recordings in RSML.

- The **super admin** approves people who sign up, creates **projects** and assigns **admins** to them (D-021, D-023).
- **Admins** upload recordings into their projects (each recording becomes a **task**), add **annotators** to the project and assign tasks to them.
- **Annotators** open their assigned tasks in the BhashaCheck editor: seed segments by importing `.rsml`/`.srt` or running VAD, then annotate segment by segment (speaker, RSML text, verified, flag, note, merge/split), and finally **submit**. Submitting completes the task (D-024, D-025).
- Every saved change to a segment is kept as a **revision** (D-028).

Everything Lite does still exists, scoped to one task (§9 parity map). v1 stays simple: one API process, Postgres, S3-compatible audio storage, no queues or caches.

---

## 2. Roles and permissions

Every account has one fixed type (D-023) and a status (D-021).

| Status                    | Can do                                                                         |
| ------------------------- | ------------------------------------------------------------------------------ |
| `pending`                 | Sign in; only `/auth/me`, `/auth/refresh` and `/auth/logout` work (D-042)      |
| `approved`                | Everything their account type allows                                           |
| `rejected`, `deactivated` | Nothing; requests return 403 **(proposed: login returns 403 with the status)** |

Inside a project, an annotator account is a member as either an **annotator** or a **reviewer** (D-056).

| Action                                                       | super_admin | admin        | annotator member                      | reviewer member                       |
| ------------------------------------------------------------ | ----------- | ------------ | ------------------------------------- | ------------------------------------- |
| Approve/reject/deactivate/reactivate users, set account type | ✓           |              |                                       |                                       |
| Create, rename, delete projects                              | ✓           |              |                                       |                                       |
| Add/remove a project's admins                                | ✓           |              |                                       |                                       |
| Add/remove a project's annotators and reviewers              | ✓           | own projects |                                       |                                       |
| Project tag sets, default code-mixing language               | ✓           | own projects |                                       |                                       |
| Upload tasks, rename/delete tasks                            | ✓           | own projects |                                       |                                       |
| Assign annotators and reviewers, reopen tasks                | ✓           | own projects |                                       |                                       |
| See a task                                                   | ✓           | own projects | tasks they transcribe                 | tasks they review                     |
| Edit a task, start/submit its stage (D-037)                  | ✓           | own projects | during transcription                  | during verification                   |
| Send a task in verification back to its annotator            | ✓           | own projects |                                       | ✓                                     |
| See a project                                                | all         | assigned     | member: counts cover only their tasks | member: counts cover only their tasks |

**Adding people (D-088).** Several people can be added at once, each with their own access and roles. On a project, a `viewer` member sees every task and changes nothing. On a task, "can edit" makes a person its annotator or reviewer (one of each at a time) and adds them to the project with that role; any number can view.

**View-only sharing (D-087).** Project admins and the super admin can share a single task with any of the project's annotators, reviewers or viewers (D-103). A viewer opens it read only: audio, transcript, RSML download, insights, versions and edits, without anyone's active time. A viewer who isn't a member sees the project with only the shared tasks (`access: "view"`). Removing a member removes their shares in that project.

"Own projects" means the admin is a member of that project. Anything a user can't see returns **404**. A visible task they may not change returns 403 (D-052); an account-status block returns 403. Each stage's submit saves an `.rsml` file to storage (D-057), and anyone who can open a task can also download its current transcript (D-068).

---

**Devices (D-083).** The task editor needs a physical keyboard; phones and other touch devices without one see a "Use a larger screen" notice there, and every other page works on any device. The editor shows it too when the window is too small for the text boxes (D-084).

**Progress (D-085).** A Progress page and a project tab show active time, tasks, verified audio, segments, verified speech and submissions per person, for a chosen period grouped by day, week or month. Admins see the people in their projects; everyone else sees only their own. An Everyone row totals what the viewer can see, counting shared work once (D-091).

**Account help (D-081, D-082).** The super admin, or a project admin for annotator accounts whose every project that admin runs, can create a password reset link (one hour, one use; a newer link replaces it) and can view the app as that user. Viewing is read only.

## 3. Architecture

```
 Next.js (apps/web) ──Bearer access JWT──► Express API (one Node process) ──► PostgreSQL
   │   refresh cookie (/api/v1/auth)          │      │
   │                                          │      └─ background VAD task: ffmpeg → Silero (onnxruntime-node)
   └── audio via short-lived signed URLs ───► S3-compatible storage ◄── presigned upload, probe, VAD read
```

- One process serves HTTP and runs at most one VAD job at a time (D-006).
- Audio never passes through the API on upload or playback **(D-035 proposed)**: the browser PUTs to a presigned URL and plays from a signed GET URL.
- ffmpeg/ffprobe read audio straight from a signed URL.

### Repository layout

```
bhashacheck/
  docker-compose.yml   Postgres 17 for dev and tests (D-030)
  packages/contracts   zod schemas + DTO types shared with the web app, BHASHACHECK_VERSION
  packages/rsml-format pure RSML/SRT codec
  apps/api/
    drizzle/           generated migrations
    src/server.ts      config → logger → Pool + migrations → listen → shutdown
    src/app.ts         createApp(deps), no side effects
    src/config/env.ts  validated env
    src/db/            client.ts, schema/*.ts
    src/http/middleware/  auth.ts (requireAuth, requireApproved, requireRole, authUser), loadProject, loadTask, notFound, errorHandler
    src/services.ts    createServices(db, config): the one place services are wired together
    src/lib/           errors, logger
    src/modules/
      auth/ users/ preferences/ projects/ members/ tasks/ storage/
      speakers/ segments/ revisions/ tagSets/ transcripts/ insights/ segmentation/ meta/
```

Each module follows routes → controller → service → repository (see `CLAUDE.md` §5).

---

## 4. Data model (PostgreSQL, Drizzle `pg-core`)

Conventions:

- ids are `uuid` (`gen_random_uuid()`), except per-task speaker ids (`integer`).
- Times are integer **ms**; timestamps are `timestamptz`.
- Enums are Postgres enums (`pgEnum`); flexible maps are `jsonb`.
- Foreign keys are explicit, and constraints live in the DB.

```
users              id, name, email (unique on lower(email)), password_hash,
                   role user_role('super_admin'|'admin'|'annotator') default 'annotator',
                   status user_status('pending'|'approved'|'rejected'|'deactivated') default 'pending',
                   is_root boolean default false, approved_by → users null, approved_at null, created_at, updated_at

refresh_tokens     id, user_id → users cascade, family_id, token_hash unique, expires_at,
                   revoked_at null, created_at                       idx(user_id), idx(family_id)

user_preferences   user_id pk → users cascade, zoom int 40, speed real 1, font_size int 16,
                   render_mode('normalized'|'verbatim'), hide_disfluencies bool true, updated_at

projects           id, name, description, default_code_mix_language null,
                   tag_overrides jsonb '{}', created_by → users, created_at, updated_at

project_members    (project_id → projects cascade, user_id → users cascade) pk,
                   roles member_role('admin'|'annotator'|'reviewer'|'viewer')[], added_by → users, added_at

tasks              id, project_id → projects cascade, name,
                   stage task_stage('transcription'|'verification') default 'transcription',
                   status task_status('unassigned'|'assigned'|'in_progress'|'completed') default 'unassigned',
                   assignee_id → users null (the annotator), reviewer_id → users null,
                   audio_storage_key, audio_original_name, audio_mime_type, audio_size_bytes bigint, audio_duration_ms,
                   audio_peaks_key null (D-060),
                   next_speaker_id int 1, metadata json '{}' (D-067, D-071), created_by → users, created_at, updated_at, completed_at null
                   check: the current stage's worker is set exactly when status <> 'unassigned'
                   check: status = 'completed' only in verification
                   idx(project_id, status), idx(assignee_id, status), idx(reviewer_id, status)

speakers           (task_id → tasks cascade, id int) pk, gender('male'|'female'|'other'|'unspecified'), language null

segments           id, task_id → tasks cascade, start_ms, end_ms, rsml text '', speaker_id int null,
                   verified bool, reviewed bool (D-089), flagged bool, note text '', attributes json null '{}' (D-071), updated_by → users, updated_at
                   fk(task_id, speaker_id) → speakers(task_id, id) no action (D-041)
                   check(start_ms >= 0 and end_ms - start_ms >= 20)    idx(task_id, start_ms, id)

segment_revisions  id bigint identity, task_id → tasks cascade, segment_id uuid (no fk: survives deletes),
                   action('create'|'update'|'delete'|'merge'|'split'), previous jsonb null,
                   edited_by → users, edited_at                       idx(segment_id, edited_at), idx(task_id, edited_at)

transcript_versions (D-062) id, task_id → tasks cascade, number int, stage,
                   event('submitted'|'approved'|'sent_back'|'restored'|'imported'), author_id → users, author_name,
                   author_role('annotator'|'reviewer'|'admin'), annotator_id/name null, reviewer_id/name null,
                   message ≤ 500, restored_from int null, storage_key unique, sha256, parent_sha256 null,
                   size_bytes, segment/verified/flagged/speaker counts, created_at
                   unique(task_id, number); restored_from set exactly when event = 'restored'

task_viewers (D-087) (task_id → tasks cascade, user_id → users cascade) pk, added_by → users, added_at
                   idx(user_id)

segmentation_jobs  id, task_id → tasks cascade, status('queued'|'running'|'succeeded'|'failed'),
                   segments_found null, error null, created_by → users, created_at, finished_at null
                   unique(task_id) where status in ('queued','running')
```

Rules:

- **Speaker ids are never reused:** `tasks.next_speaker_id` only increases. Import raises it to the highest imported id + 1.
- **Deleting a speaker:** in one transaction, the service sets `speaker_id = null` on its segments, then deletes the speaker. The FK blocks any delete that skips this step (D-041). Speaker 1 can't be deleted (D-007).
- **Tag overrides** (`projects.tag_overrides`) map a category to a normalised value (D-032). A missing category follows the defaults in `packages/rsml-format` (D-076); accents are app-level.
- **Revisions (D-028):** each segment write inserts `previous` (the prior field values; `null` for create) in the same transaction. An `update` within 60 s of the same user's last `update` on that segment doesn't add a row, so autosave bursts collapse.
- **Assignment:** setting `assignee_id` moves `unassigned → assigned`; clearing it moves back to `unassigned`. Removing an annotator from a project unassigns their unfinished tasks; completed tasks keep the assignee (D-039). Membership of the assignee is checked by the service (D-041).
- **Database-level limits and invariants (D-041):** name lengths, `rsml`/`note` lengths, preference ranges, and the CHECKs tying status to assignee, `completed_at`, `finished_at` and revision `previous`.
- Segment order everywhere is `start_ms, id`.

---

## 5. API (`/api/v1`)

JSON, camelCase, zod schemas from `packages/contracts`. Auth is `Authorization: Bearer <access JWT>`, except the public auth routes.

### Errors

`{ "error": { "code", "message", "details"? } }`

| HTTP | Code                | When                                                                                                            |
| ---- | ------------------- | --------------------------------------------------------------------------------------------------------------- |
| 400  | `VALIDATION`        | Malformed request                                                                                               |
| 401  | `UNAUTHORIZED`      | Missing/expired/invalid token, wrong credentials                                                                |
| 403  | `FORBIDDEN`         | Account `pending`, `rejected` or `deactivated` (D-042); or a visible resource the caller may not change (D-052) |
| 404  | `NOT_FOUND`         | Missing **or not visible to the caller**                                                                        |
| 409  | `CONFLICT`          | Email taken, speaker 1 delete, `replaceExisting` missing, VAD job active, illegal status transition             |
| 413  | `PAYLOAD_TOO_LARGE` | Over a size limit                                                                                               |
| 415  | `UNSUPPORTED_MEDIA` | Not audio / not `.rsml`/`.srt`                                                                                  |
| 422  | `RULE_VIOLATION`    | Domain rule broken (tag conflict, times outside audio, bad split point, merge of last segment, no cues)         |
| 429  | `RATE_LIMITED`      | Too many auth attempts                                                                                          |
| 500  | `INTERNAL`          | Unexpected                                                                                                      |

Limits: JSON 1 MB; audio 500 MB; transcript 10 MB; segment `rsml` 20,000 chars; `note` 2,000; names 200.

### Auth and accounts (D-029, D-029-a, D-042) ✅ implemented

| Method  | Path              | Who                             | Notes                                                                                                                    |
| ------- | ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| POST    | `/auth/register`  | public, rate-limited            | `{name, email, password}` → 201 `{user}`, status `pending`                                                               |
| POST    | `/auth/login`     | public, rate-limited            | → 200 `{accessToken, user}` + refresh cookie; 401 bad credentials; 403 rejected/deactivated                              |
| POST    | `/auth/refresh`   | refresh cookie                  | rotates the refresh token → `{accessToken}`; failure clears the cookie                                                   |
| POST    | `/auth/logout`    | refresh cookie (optional)       | revokes the token family, clears the cookie → 204                                                                        |
| GET     | `/auth/me`        | signed in (pending or approved) | `{user}`                                                                                                                 |
| PATCH   | `/me`             | approved                        | `{name}` → `{user}`                                                                                                      |
| PATCH   | `/me/password`    | approved                        | `{currentPassword, newPassword}` → `{accessToken}` + new cookie; revokes all other logins; 422 on wrong current password |
| GET/PUT | `/me/preferences` | approved                        | zoom, speed, fontSize, renderMode, hideDisfluencies; GET returns defaults until first PUT                                |

### User administration (super admin)

| Method | Path                        | Notes                                     |
| ------ | --------------------------- | ----------------------------------------- |
| GET    | `/users?status=&role=`      | list                                      |
| POST   | `/users/:userId/approve`    | `{role}`, including `super_admin` (D-099) |
| POST   | `/users/:userId/reject`     |                                           |
| POST   | `/users/:userId/deactivate` | revokes all refresh tokens                |
| POST   | `/users/:userId/reactivate` |                                           |
| PATCH  | `/users/:userId`            | `{role}` (D-099)                          |

One super admin is **root**: the first one, seeded from the server settings. Any super admin can make someone a super admin. Only root can change or deactivate another super admin, nobody can change root or their own account here, and every user object carries `isRoot` (D-099).

### Projects and members ✅ implemented (D-052)

Every project in a response carries `access` (`manage` | `annotate` | `review`) and `taskCounts` (`total`; `unassigned`, `assigned`, `inProgress` for transcription; `inVerification`; `completed`). For annotators and reviewers, the counts cover only their own tasks.

| Method          | Path                                           | Who                            | Notes                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET             | `/projects`                                    | approved                       | super admin: all; others: member projects → `{projects}`                                                                                                                                                   |
| POST            | `/projects`                                    | super admin                    | `{name, description?}` → 201 `{project}`                                                                                                                                                                   |
| GET             | `/projects/:projectId`                         | member/SA                      | `{project}`                                                                                                                                                                                                |
| PATCH           | `/projects/:projectId`                         | SA; admin only the defaults    | `{name?, description?, defaultCodeMixLanguage?, defaultDialect?, defaultAccent?, defaultDomain?, rsmlEnabled?, annotatorFilters?, annotatorSorting?, navigationButtons?}`; 403 if an admin renames         |
| DELETE          | `/projects/:projectId`                         | SA                             | 204; deletes tasks, then their audio objects                                                                                                                                                               |
| GET             | `/projects/:projectId/members`                 | admin/SA                       | `{members: [{user, roles, addedAt}]}`, including every approved super admin (D-098)                                                                                                                        |
| GET             | `/projects/:projectId/member-candidates?role=` | admin/SA (role=admin: SA only) | approved users of that role not yet in the project → `{users}`                                                                                                                                             |
| POST            | `/projects/:projectId/members`                 | SA (admins), admin/SA (others) | `{userId, roles}` → 201 `{member}`; 422 pending, super admin or role/account mismatch; 409 member                                                                                                          |
| PATCH           | `/projects/:projectId/members/:userId`         | as above                       | `{roles}` → `{member, unassignedTasks}`; unfinished tasks of a dropped role become unassigned (D-078)                                                                                                      |
| DELETE          | `/projects/:projectId/members/:userId`         | as above                       | → `{unassignedTasks}`; their unfinished transcriptions or reviews become unassigned                                                                                                                        |
| GET/POST/DELETE | `/projects/:projectId/tag-sets…` ✅            | admin/SA (GET: members)        | `GET` → `{tagSets}`; `POST :category/entries {value, label?}`, `DELETE :category/entries/:value`, `POST :category/reset` → `{tagSets}`; `GET :category/entries/:value/usage` → `{segments, tasks}` (D-058) |
| GET             | `/projects/:projectId/export`                  | admin/SA                       | zip of `.rsml` **(D-034 proposed)**                                                                                                                                                                        |

### Tasks ✅ implemented (D-035, D-050, D-052, D-056)

| Method | Path                                                    | Who               | Notes                                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/projects/:projectId/tasks?stage=&status=&assigneeId=` | member/SA         | `{tasks}`; others than admins get their own and shared tasks                                                                                                                                                                                                                                                            |
| POST   | `/projects/:projectId/task-uploads`                     | admin/SA          | `{fileName, contentType, sizeBytes}` → 201 `{uploadUrl, storageKey, headers, expiresAt}`; 413 over `MAX_AUDIO_BYTES`                                                                                                                                                                                                    |
| POST   | `/projects/:projectId/tasks`                            | admin/SA          | `{storageKey, originalName, name?, transcript?: {fileName, text}}` → probes the object → 201 `{task, transcript?: {segmentsImported, warnings}}`; with a transcript, the task, its segments and v1 `imported` are created in one transaction (D-064); 415 not audio; 422 foreign/missing key or no cues; 409 key reused |
| GET    | `/tasks/:taskId`                                        | can open          | editor aggregate (D-053): `{task, project: {id, name, access, defaultCodeMixLanguage, defaultDialect, defaultAccent, defaultDomain, rsmlEnabled, annotatorFilters, annotatorSorting, navigationButtons, tagOverrides}, defaults, audio: {url, expiresAt, peaksUrl}, speakers, segments, canEdit}`                       |
| PATCH  | `/tasks/:taskId`                                        | admin/SA          | `{name}`                                                                                                                                                                                                                                                                                                                |
| GET    | `/tasks/:taskId/audio`                                  | can open          | fresh signed links `{audio: {url, expiresAt, peaksUrl}}`; the editor calls it when playback fails (D-060)                                                                                                                                                                                                               |
| DELETE | `/tasks/:taskId`                                        | admin/SA          | deletes the audio, peaks and transcript files too                                                                                                                                                                                                                                                                       |
| POST   | `/tasks/:taskId/assign`                                 | admin/SA          | `{userId \| null}`; transcription only; an annotator or admin member                                                                                                                                                                                                                                                    |
| POST   | `/tasks/:taskId/assign-reviewer`                        | admin/SA          | `{userId \| null}`; a reviewer or admin member; before completion                                                                                                                                                                                                                                                       |
| POST   | `/tasks/:taskId/start`                                  | worker/admin/SA   | `assigned → in_progress` in the current stage                                                                                                                                                                                                                                                                           |
| POST   | `/tasks/:taskId/submit`                                 | worker/admin/SA   | `{message?}`; transcription → verification, or verification → `completed`; commits a version (D-062)                                                                                                                                                                                                                    |
| POST   | `/tasks/:taskId/send-back`                              | reviewer/admin/SA | `{message?}`; verification → transcription, assigned to the same annotator; commits a version (D-062)                                                                                                                                                                                                                   |
| POST   | `/tasks/:taskId/reopen`                                 | admin/SA          | `completed` → verification `assigned`, same reviewer                                                                                                                                                                                                                                                                    |

`GET /tasks/:taskId/viewers`, `GET /tasks/:taskId/viewer-candidates`, `POST /tasks/:taskId/people` and `DELETE /tasks/:taskId/viewers/:userId` (admin/SA) manage who else has a task (D-087, D-088).

A task response carries `{id, projectId, name, stage, status, assignee: {id, name} | null, reviewer: {id, name} | null, audio: {originalName, mimeType, sizeBytes, durationMs}, metadata: {key: value}, scores: {key: {mean, min, max}}, progress: {segments, transcribed, verified, flagged, speakers, segmentMs, verifiedMs, verifiedRawMs, activeMs, activeByPerson: [{id, name, activeMs}], words, verifiedWords, comparedSegments, segmentWer, comparedMinutes, minuteWer, wordsDelta}, createdAt, updatedAt, completedAt}`.

`metadata` is the `[metadata]` section of the task's transcript file (D-067): kept when the task is created with a transcript, and replaced when an admin imports a file that has one. At most 100 keys, with values cut to 1000 characters; the order is kept, and `PUT /tasks/:taskId/metadata` edits it. `scores` summarises the numeric values on the segments' metadata lines (D-071). `progress` is computed on read (D-072, D-073). The project page filters and sorts by all three in the browser.

Illegal transitions return 409. Reassigning an in-progress stage resets it to `assigned`; a completed task must be reopened before its people change. Editor writes: the current stage's worker's first write on an `assigned` task moves it to `in_progress` (D-053, proposed); a `completed` task refuses writes with 409 until it's reopened (decided); anyone else who can see the task gets 403.

### Inside a task (Lite parity, v1 contracts moved under `/tasks/:taskId`)

Speakers, segments and revisions ✅ implemented (D-053). Import, export, insights and segmentation jobs come with slices 5 and 6.

| Method         | Path                                                 | Notes                                                                                                                                                      |
| -------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST           | `/tasks/:taskId/speakers`                            | `{gender, language}`; id from `next_speaker_id`                                                                                                            |
| PATCH / DELETE | `/tasks/:taskId/speakers/:speakerId`                 | delete → `{unassignedSegments}`; 409 for speaker 1                                                                                                         |
| POST           | `/tasks/:taskId/speakers/:speakerId/fill-unassigned` | `{updated}`                                                                                                                                                |
| POST           | `/tasks/:taskId/segments`                            | `{startMs, endMs, speakerId?}`                                                                                                                             |
| PATCH / DELETE | `/tasks/:taskId/segments/:segmentId`                 | partial update                                                                                                                                             |
| POST           | `/tasks/:taskId/segments/:segmentId/merge-next`      | `{segment, removedId}`                                                                                                                                     |
| POST           | `/tasks/:taskId/segments/:segmentId/split`           | `{atMs}` → `{updated, created}`                                                                                                                            |
| POST           | `/tasks/:taskId/segments/verify-all`                 | `{verified}`                                                                                                                                               |
| GET            | `/tasks/:taskId/segments/:segmentId/revisions`       | newest first                                                                                                                                               |
| GET            | `/tasks/:taskId/revisions?cursor=`                   | task-wide activity, paginated                                                                                                                              |
| GET            | `/tasks/:taskId/versions`                            | `{versions}`, newest first (D-062)                                                                                                                         |
| GET            | `/tasks/:taskId/versions/:number`                    | `{version, download: {url, expiresAt}}`, a signed link named `<task>-v0003.rsml`                                                                           |
| PUT            | `/tasks/:taskId/metadata`                            | `{metadata}` replaces the `[metadata]` pairs → `{task}`; editor write rules (D-071)                                                                        |
| POST           | `/tasks/:taskId/transcript-import`                   | `{text, fileName?, replaceExisting}` → `{segmentsImported, configApplied, configError?, warnings}`; saves the file as an `imported` version (D-059, D-064) |
| PATCH          | `/tasks/:taskId/defaults`                            | the task's default dialect, accent and domain, set by whoever can edit it; `null` uses the project's (D-086)                                               |
| GET            | `/tasks/:taskId/export`                              | the current transcript as an `.rsml` attachment (D-068)                                                                                                    |
| POST           | `/tasks/:taskId/segmentation-jobs`                   | `{replaceExisting}` → 202 `Job`                                                                                                                            |
| GET            | `/tasks/:taskId/segmentation-jobs/:jobId`            | status                                                                                                                                                     |

Segment rules are unchanged from v1:

- **Add:** the default speaker is 1 if it exists; times are clamped to the duration.
- **Merge:** texts are joined with a space; the speaker falls back to the next segment's; `verified` resets (kept when the reviewer merges two verified segments); `flagged` is OR'ed; notes are joined with `" / "`.
- **Split:** requires `start+20 < at < end-20`; the text stays on the first half.

### Meta

`GET /health` (public, DB ping) · `GET /meta` (public) → `{ bhashacheckVersion, rsmlVersion }` (`rsmlVersion` after Step 0).

---

## 6. Key flows

**Sign-up and approval**

1. `register` creates a `pending` user.
2. `login` works, and the web app shows the "awaiting approval" screen.
3. The super admin lists `?status=pending` and approves with a role.
4. The next request succeeds, because `requireAuth` reads status from the DB every time.

**Login and refresh**

- `login` verifies the password, then issues a 15-minute access JWT plus a refresh token in a family.
- `refresh` verifies the cookie, revokes the old token, issues a new one in the same family, and returns a new access JWT.
- Presenting a revoked token revokes the whole family (theft signal).
- `logout`, deactivation and password changes revoke families.

**Project setup**

1. The super admin creates a project and adds admins.
2. An admin adds annotators and sets the code-mixing language and tag sets.

**Task upload (D-035, D-050) ✅**

1. The admin asks for a presigned URL; the API checks the size and content type and generates `projects/<projectId>/audio/<uuid>.<ext>`.
2. The browser PUTs the file straight to S3, sending the returned `headers`. The bucket's CORS rule (from `pnpm storage:setup`) allows `WEB_ORIGIN`.
3. The admin confirms with `POST /projects/:projectId/tasks`: the API checks the key belongs to the project, HEADs the object, then streams it through `music-metadata` for type and duration. Non-audio is deleted with a 415. Then ffmpeg reads the object through an internal signed URL and the API stores waveform peaks at `projects/<projectId>/peaks/<uuid>.json` (D-060; a failure is logged and the task has no peaks). The task is inserted as `unassigned`.
4. Objects uploaded but never confirmed stay in the bucket. A periodic orphan sweep is **(proposed)** for later.
5. **Bulk upload (D-064):** the admin selects recordings and `.rsml` / `.srt` files together; the upload panel pairs them by name into a table, with slots for missing files, a "No transcript" choice and checks done in the browser. Three rows upload at a time; each row's confirm call carries its transcript, so the task, its segments and its first version (`imported`) are created together or not at all. A retry resumes from the failed step, and a 409 for an upload that already became a task counts as done. At most `FFMPEG_CONCURRENCY` (default 2) waveform jobs run at once per API process.

**Assignment and annotation**

1. The admin assigns a task to an annotator member and, at any point before completion, a reviewer member.
2. The annotator opens it (aggregate + signed audio and peaks URLs) and starts it, or simply starts editing. The editor draws the waveform from the peaks and streams the audio; without peaks it downloads and decodes the audio in the browser (D-060).
3. Edits are saved per field (D-055). Each write and its revision go in one transaction.
4. Structural operations are single transactional endpoints.
5. The annotator submits, with an optional message: the task moves to verification and a new version of the `.rsml` file is committed (D-057, D-062).
6. The reviewer edits and verifies, then either sends the task back to the annotator or approves it, each committing a version; approving makes the task `completed`. The editor's History drawer lists every version with its author, credits, message and stats, and downloads any of them.
7. An admin may reopen a completed task; it returns to its reviewer.

**Import (D-059):** as v1 (`parseTranscript` → `{cues, config}`), applied in one transaction: project-level config (tag sets, code-mix language) only if `rsml-format`'s vocabulary rules accept the whole tag set and the caller is a project admin; the speaker roster on the task; segments replaced (revisions record a `delete` per removed segment and a `create` per new one); an unknown `primary` becomes null plus a warning. Admins import at any stage, the annotator during transcription; reviewers don't.

**Export:** as v1, from current rows. The config block carries the versions, the project's effective tag sets, the code-mix language, the task's roster and its `[metadata]`. Committed files (`projects/<p>/transcripts/<task>/v0001.rsml`, written once) end with an `[annotation]` section crediting the assigned annotator (`annotator_id`, `annotator_name`) and, from verification on, the reviewer (`reviewer_id`, `reviewer_name`) (D-061), then a `[version]` section with the number, event, stage, time, author, message and the previous version's SHA-256 (D-062). Flags and notes are per segment, one pair per cue.

**Insights (D-069):** tag counts are worked out in the browser from the task's segments, so there is no endpoint.

**VAD:**

1. The service checks `replaceExisting`, inserts a `queued` job and kicks the in-process runner.
2. The runner pipes ffmpeg (`-i <signed URL> -ac 1 -ar 16000 -f f32le pipe:1`) frame by frame into the Silero detector, ported from vad-web `NonRealTimeVAD` with `redemptionMs: 200`.
3. One transaction replaces the segments (default speaker), writes revisions and marks the job `succeeded`.
4. On boot, `running` jobs become `failed` and `queued` jobs are picked up.

---

## 7. Cross-cutting

- **Env:**
  - now: `NODE_ENV`, `PORT`, `DATABASE_URL`, `WEB_ORIGIN`, `LOG_LEVEL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (both required, ≥ 32 chars, different), `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS`, `BCRYPT_ROUNDS`, `AUTH_RATE_LIMIT_MAX`, and `SUPER_ADMIN_NAME`/`SUPER_ADMIN_EMAIL`/`SUPER_ADMIN_PASSWORD` (D-038);
  - storage: `S3_ENDPOINT` (S3-compatible servers only), `S3_PUBLIC_ENDPOINT` (only if browsers reach storage at a different host than the API does), `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `MAX_AUDIO_BYTES`, `UPLOAD_URL_TTL_SECONDS`, `AUDIO_URL_TTL_SECONDS`.
- **Passwords:** bcrypt, cost 12, at most 72 bytes (D-036); unknown emails are compared against a dummy hash so timing doesn't reveal accounts.
- **Security:** helmet; CORS limited to `WEB_ORIGIN` with credentials (for the refresh cookie); rate limit on `/auth/*`; zod on every input; server-generated storage keys; `execFile` with argument arrays.
- **Validation/errors:** controllers `schema.parse(...)` (D-015); `AppError` and `ZodError` go through one `errorHandler`.
- **Transactions:** `db.transaction(async (tx) => …)`. Pass `tx` down to repositories; never mix in storage or network calls.
- **Logging:** pino + pino-http with a request id; never log tokens, passwords or signed URLs.
- **Migrations:** run at boot. `pnpm db:generate` after schema changes; never edit an applied migration.

---

## 8. Phases

0. **`rsml/core`** in the rsml repo (D-005). Blocked on repo access.
1. **Scaffold** ✅ on Postgres: workspace, tooling, config, Pool + migrations, middleware, `/health`, `/meta`, per-file test databases.
2. **Schema** ✅: §4 tables, `drizzle/0000_initial_schema.sql`, constraint tests.
3. **Auth and accounts** ✅: register/login/refresh/logout/me, approval and user admin, profile and password, preferences, rate limiting, super admin seed (D-038).
4. **Projects and members** ✅, project settings ✅; tag sets moved to slice 5 (needs Step 0).
5. **Storage and tasks** ✅: S3 module, presigned upload, probe, CRUD, assignment, lifecycle.
6. **Task editor** ✅: speakers, segments, merge/split/verify-all, revisions, the ported editor UI; project stages and RSML files in storage (D-056, D-057).
7. **`rsml-format`, then import/export** (task and project).
8. **Insights.**
9. **Segmentation** (runner, decode, detector).
10. **CI** (Postgres service). Dockerfiles and Dokploy notes ✅ (`docs/deploy.md`).

From phase 3 onward, work ships as **vertical slices** (D-047): each backend phase lands with its web UI.

| Slice | API                                                           | Web                                                                         |
| ----- | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1 ✅  | auth, accounts (phase 3)                                      | sign in/up, awaiting approval, profile, user admin                          |
| 2 ✅  | projects and members (phase 4, without tag sets)              | projects list, project page, member management                              |
| 3 ✅  | storage and tasks (phase 5)                                   | task upload, task list, assignment, task page                               |
| 4 ✅  | task editor (phase 6), stages, RSML files                     | the ported Lite editor: waveform, segments, speakers; reviewer and stage UI |
| 5     | rsml-format, import/export, tag sets, insights (needs Step 0) | setup screen, settings drawer, insights                                     |
| 6     | segmentation (phase 9)                                        | "auto-segment" with progress                                                |

## 8a. Web app (`apps/web`)

- Next.js 16 App Router; signed-in pages render on the client because the refresh cookie lives on the API host (D-045, D-049).
- Talks to the API only through `src/lib/api` (REST + JSON; Bearer access token; refresh cookie for `/auth/*`). Audio will stream from signed storage URLs; VAD progress is polled.
- UI is a faithful port of Lite with Bootstrap 5 (D-046); data via TanStack Query; forms via react-hook-form + contracts schemas (D-048).
- Public API docs, no sign-in: `/docs`, `/docs/reference` and `/docs/openapi.json`, rendered from `docs/api.md` and `docs/openapi.json` (D-066).
- Deployment: `docs/deploy.md` (Dokploy, `app.<domain>` + `api.<domain>`, watch paths).

---

## 9. Lite parity and fixes

| Lite feature                                               | Now                                     |
| ---------------------------------------------------------- | --------------------------------------- |
| One project in IndexedDB                                   | Many tasks per project, in Postgres     |
| Audio blob in IndexedDB                                    | S3 object + signed URLs                 |
| Import/export `.rsml`/`.srt` (incl. legacy formats)        | Per task; project export as a zip       |
| Client VAD                                                 | Server job per task                     |
| Segments: add/delete/edit/merge/split/verify-all/flag/note | Per task, transactional, with revisions |
| Speakers, fill-unassigned                                  | Per task                                |
| Tag sets, accents, code-mix language                       | Per project (D-032)                     |
| Insights                                                   | Per task                                |
| UI preferences in localStorage                             | Per user                                |

Fixes carried from v1:

1. Integer-ms times (no `,1000`).
2. A monotonic speaker counter.
3. Speaker delete unassigns its segments.
4. Unknown imported speakers become null with a warning.
5. UUID ids.
6. Granular, transactional writes.
7. Public `rsml/core` instead of hidden DOM editors and private APIs.
8. A pinned rsml version.
9. Server-probed duration.
10. A single-transaction import.
11. `replaceExisting` consent.
12. A bundled VAD model.

New in v2: revision history and role-based access.

---

## 10. Verification

- **Unit:** `rsml-format` round-trips Lite fixtures byte for byte (legacy layouts, note escaping, `999.9996 s → 00:16:40,000`); insights parity with `insights.js`; merge/split rules; revision collapsing.
- **Integration** (Vitest + supertest, a throwaway database per test file, D-027):
  - status gate (pending/rejected/deactivated blocked immediately);
  - refresh rotation and reuse detection;
  - every permission row in §2, including 404 for non-visible resources;
  - task lifecycle transitions;
  - speaker counter and delete;
  - import with an invalid tag set;
  - `replaceExisting`;
  - a single active VAD job.
- **VAD parity:** the detector and vad-web agree within ±1 frame on a fixture.
- **E2E smoke:**
  1. sign up, approve, create a project, add an annotator;
  2. upload a task, assign it, run VAD;
  3. edit, merge, split, submit;
  4. export, then import into a new task; the aggregates match.
