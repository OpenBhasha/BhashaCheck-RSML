# Decisions log

Every decision that shapes the system is recorded here, newest first within each group. Claude proposes options; the owner decides; the decision is logged in the same change.

**Status values:** `decided` (by the owner) · `proposed` (Claude's default; owner to confirm or overturn) · `open` (needs a decision) · `superseded`.

Format for new entries:

```md
### D-103 — Viewers come from the project only

- Date: 2027-01-01 · Status: decided (owner: "only to the people in that project")
- Decision: a task can be shared for viewing only with the project's annotators, reviewers and viewers. The candidates list and `POST /tasks/:taskId/people` with view access both enforce it. Replaces "any approved account" in D-087.
- Consequences: earlier shares to people outside the project keep working until an admin removes them. No migration.

### D-102 — Progress: every member, and annotation or review

- Date: 2026-12-23 · Status: decided
- Decision: Progress lists every approved project member the viewer may see, with zeros if they did nothing, and a Work drop-down shows all work, annotation only or review only.
- Consequences: replaces D-085's list of only those with work. `GET /progress` takes `stage=transcription|verification`. An edit's stage is read from the task's submit and send-back history. With a stage chosen, the list holds members with that role, plus anyone else who did such work.

### D-101 — Tests before deploying

- Date: 2026-12-23 · Status: decided
- Decision: a GitHub Action runs `pnpm check` on every push and pull request, then raises the version and starts the Dokploy deploys through its API.
- Consequences: each push deploys once, and only if the checks pass, after Auto Deploy is turned off and four secrets are added (docs/deploy.md §5). Automatic segmentation is put off, and the whole-project zip is not needed.

### D-100 — App version

- Date: 2026-12-23 · Status: decided (owner: versioning with a GitHub Action, shown in the app); details proposed
- Decision: `BHASHACHECK_VERSION` in `packages/contracts/src/version.ts` is the one version, shown beside the logo and in the editor's settings. Every push to `main` that changes `apps/` or `packages/` raises the patch number, commits it as `chore(release): vX.Y.Z` and tags it. Edit the file yourself to set a minor or major version.
- Consequences: it starts at 1.0.0. Pull before the next push, because the action adds a commit. That commit also triggers Dokploy, so a push deploys twice. The action runs no tests. The same number is written into saved RSML files and returned by `/meta`.

### D-099 — Root super admin, and granting super admin access

- Date: 2026-12-23 · Status: decided
- Decision: any super admin can make a pending or existing account a super admin. The first super admin is root. Only root can change the role of another super admin or deactivate them; nobody can change root, or their own role or status.
- Consequences: replaces D-038's "the API can never create or change a super admin". `users.is_root` (migration 0022) holds it; the migration marks the earliest approved super admin, and the seed marks one if none is. User objects gain `isRoot`, and `approve` and `PATCH` accept `super_admin`. A demoted super admin keeps their assigned tasks, so an admin may need to reassign those in projects they aren't a member of.

### D-098 — Admins can annotate and review

- Date: 2026-12-23 · Status: decided
- Decision: every admin of a project, and every super admin, can be chosen as a task's annotator or reviewer, with no setup. Super admins are listed among every project's members.
- Consequences: replaces D-078's limit for admin accounts on who can be assigned; their member roles are unchanged. Removing an admin from a project, or dropping the admin role, unassigns their unfinished tasks. Super admins can't be removed. No schema change.

### D-097 — Editor bar at the top

- Date: 2026-12-23 · Status: decided
- Decision: the editor's bar (shortcuts, segment counts, save state, view controls, download) sits under the task header, above the segments. The waveform stays at the bottom.

### D-096 — Two sets of task buttons

- Date: 2026-12-23 · Status: decided (replaces the task-button switch in D-092 and the no-submit rule in D-094)
- Decision: each project shows everyone either Submit for verification / Approve, or Prev / Next / Save & next. In the second, Save & next and Shift+Enter on the last segment submit or approve once every segment is checked, without confirmation, then open the next task. Send back stays. Prev and Next have no shortcuts. In the first, Shift+Enter only verifies and moves to the next segment.
- Proposed: Submit and Approve is the default. Start task and Reopen stay in both. Only the stage's own worker submits through Save & next, so an admin can't submit for someone else in that mode.
- Consequences: `projects.navigation_buttons` (default false) replaces `annotator_task_nav`.

### D-095 — Page controls on tables, and assigning many tasks

- Date: 2026-12-23 · Status: decided (pagination); proposed (bulk assignment)
- Decision: the tasks, members, users and progress tables are paginated by our own React control (25 rows by default), with no new dependency. Admins tick tasks and assign an annotator or reviewer to all of them; the web app calls the existing assign endpoints one task at a time and skips tasks past that stage.

### D-094 — Task buttons, Save & next

- Date: 2026-12-23 · Status: decided
- Decision: a task has Prev, Next and Save & next. Save & next, and Shift+Enter on the last segment, go to the first unchecked segment while any is left; once all are checked they save and open the next open task. Neither submits or approves.
- Proposed: tasks are walked in the order they were added.

### D-093 — RSML off

- Date: 2026-12-23 · Status: decided
- Decision: with RSML disabled the editor is a plain transcript box with no preview, tags or RSML tools. Text is shown exactly as stored; nothing is rewritten.
- Proposed: the Download RSML button is hidden; import and the files saved at each stage are unchanged.

### D-092 — Project feature switches

- Date: 2026-12-23 · Status: decided
- Decision: each project has switches for RSML, and for annotators' filters, table sorting and task buttons, set on its Settings page by its admins. The annotator switches don't limit reviewers or admins. Stage and status filters are always shown.
- Consequences: `projects.rsml_enabled`, `annotator_filters`, `annotator_sorting`, `annotator_task_nav` (all default true). Search is kept when filters are hidden. The limits are in the web app only. Someone who is both annotator and reviewer in a project is limited on its task list, but not on a task they review.

### D-091 — Totals on Progress

- Date: 2026-12-16 · Status: decided
- Decision: Progress shows an Everyone row under the totals and in each period. Work shared by several people (task, segment, audio, speech) is counted once; active time and submissions add up.
- Consequences: the progress response gains `everyone: {total, periods}`, computed by the server over what the caller can see.

### D-090 — Stepping through Progress periods

- Date: 2026-12-16 · Status: decided
- Decision: arrows on Progress move the chosen period back or forward by its own length: a day, a calendar week, a calendar month, or the span of a custom range. They never pass today. All time has none.

### D-089 — Reviewer's tick on every segment

- Date: 2026-12-16 · Status: decided
- Decision: each segment has a second tick, `reviewed`, for the reviewer. It appears once the reviewer has started the task, next to the annotator's `verified` box. Only the assigned annotator can change `verified` and only the assigned reviewer can change `reviewed`; project and super admins see both but can't tick either unless they hold that assignment. Every segment must be reviewed before the task can be approved; sending back needs none. A change to a segment's times, text or speaker by anyone but the reviewer clears its tick.
- Consequences: `segments.reviewed` column; `reviewed` is not written into RSML files, so an import or a restored version starts unreviewed. Splits and merges by the reviewer keep the ticks of the segments they came from. Tasks approved before this decision had every segment marked reviewed by a one-off migration (`0018_review_approved_tasks`), since the reviewer had approved the whole task.

### D-NNN — Title

- Date: YYYY-MM-DD · Status: decided | proposed | open | superseded by D-NNN
- Context: why this needed deciding
- Options: what was considered
- Decision: what we chose
- Consequences: what follows from it
```

---

## Open

### D-063 — Showing who last edited each segment

- Date: 2026-11-30 · Status: open (owner will decide later)
- Context: the data exists already. `segments.updated_by` / `updated_at` hold the last edit (the editor isn't in the API response yet); `segment_revisions` holds the full history (same-editor edits within 60 s collapsed), served by `GET /tasks/:taskId/segments/:segmentId/revisions` and `GET /tasks/:taskId/revisions`, with no UI yet. The `.rsml` cue line can't carry it without breaking Lite.
- Options: (A) in the app: "last edited by X · time" on each segment row and/or a per-segment history popover; (B) in the file: a `[segment_edits]` section at the end of the config block (cue number = editor id, name, time), last editor only, a snapshot at each version; or both. Recommended: A, plus B if the files are used outside the app.

### D-034 — Export scope

- Status: the whole-project zip is not needed (D-101); it was open (proposed: admins can export a project as a zip of `.rsml` files). Per-task download is decided in D-068.

### D-031 — How the reference spreadsheet's corpus features fit

- Status: open
- Context: `../RSML_Annotation_Platform_System_Design.xlsx` describes a shared corpus of short clips ingested from CSV (`audio_url`, `rsml_text`, `language`, `speaker`), editable by any approved user, plus a whole-corpus export. The owner is checking stakeholder intent.
- Options: add CSV ingestion as another way to create tasks · drop it · revisit after v1.

### D-017 — BhashaCheck version number for the full-stack app

- Status: open
- Context: Lite is at 1.0.4. `packages/contracts/src/version.ts` holds a placeholder `0.1.0`, and this number is written into every exported `.rsml` file.
- Options: continue Lite's numbering (e.g. 1.1.0) · start a new major (2.0.0) · keep 0.x until the first deploy.

### D-016 — Where the design documents live

- Status: open
- Context: the PDF and the explainer live in `../docs/`, outside this repo, and both now predate D-019 to D-030. `docs/design.md` here is the working copy.
- Options: move them into `docs/` · keep them outside.

---

## Proposed, awaiting owner confirmation

### D-053 — Speakers, segments and revisions API choices (slice 4 API)

- Date: 2026-11-18 · Status: proposed, except the write guard (a completed task refuses edits with 409 until reopened), decided 2026-11-19 with D-056
- Decision:
  - **Who edits (assumes D-037's proposed default):** anyone who can open a task can edit it: its assignee, the project's admins and the super admin. Annotators can't open other people's tasks (404).
  - **Write guard:** every editor write (speakers and segments) runs in one transaction that first locks the task row (`select … for update`). That serialises edits per task, keeps `next_speaker_id` safe and stops a submit racing an edit.
    - A `completed` task refuses writes with **409 `CONFLICT`** ("reopen it to make changes").
    - The **assignee's** first write on an `assigned` task moves it to `in_progress`, in the same transaction. Admin edits don't start the task.
  - **`GET /tasks/:taskId`** is now the editor aggregate: `{ task, project: { id, name, access, defaultCodeMixLanguage, tagOverrides }, audio, speakers, segments }`. Segments are ordered by `start_ms, id`. It lives in a small `editor` module that composes the tasks, projects, speakers and segments services.
  - **Speakers:**
    - delete returns 200 `{ unassignedSegments }`;
    - deleting speaker 1 is 409 even if it doesn't exist yet;
    - unknown speaker ids are 404;
    - speaker delete and fill-unassigned change segments through the segments service, so those changes get revisions too.
  - **Segments:**
    - a `speakerId` that isn't in the task is **422**, detected from the `segments_speaker_fk` violation;
    - an omitted `speakerId` on create means "speaker 1 if it exists", resolved in the insert;
    - times are clamped to `[0, duration]`, then a span under 20 ms is 422;
    - a PATCH that changes nothing writes no revision;
    - merging the last segment and a split point outside `(start+20, end−20)` are 422;
    - **merge keeps the later end** (`max(end, next.end)`). Lite took `next.end`, which shrinks a segment when the next one is nested inside it;
    - verify-all returns `{ updated }`, the number of segments whose flag changed.
  - **Revisions (D-028):**
    - merge writes `merge` on the kept segment and `delete` on the removed one;
    - split writes `split` on the original and `create` on the new half;
    - the 60 s collapse compares against the segment's latest revision using the database clock;
    - `GET /tasks/:taskId/revisions` pages newest first, 50 at a time; `nextCursor` is the last revision id. `GET /segments/:segmentId/revisions` returns all of a segment's revisions, newest first.
  - **Contracts:** `packages/contracts/src/{speakers,segments}.ts`. `SPEAKER_GENDERS`, `REVISION_ACTIONS` and `SegmentSnapshot` now live there and the Drizzle enums use them, with the same values, so there's no migration.

### D-052 — Projects, members and tasks implementation choices (slices 2 and 3)

- Date: 2026-11-09 · Status: proposed
- Decision:
  - **Access** is computed in one place, `modules/access/access.service.ts`:
    - super admin → `manage` on every project;
    - admin member → `manage`;
    - annotator member → `annotate`, and only for tasks assigned to them;
    - anything else → 404.
  - **Forbidden actions:** a visible resource you may not change returns **403 `FORBIDDEN`** (e.g. an admin renaming a project, or an annotator calling admin endpoints). This extends `FORBIDDEN` beyond account status (D-042).
  - **Who may change what:**
    - project name and description: super admin only; the code-mixing language: any project admin;
    - adding or removing admins: super admin only; annotators: project admins too;
    - pending users and super admins can't be added (422); duplicates are 409.
  - **Task lifecycle details:**
    - `start` is required before `submit`; slice 4 may auto-start on the first edit;
    - reassigning an in-progress task resets it to `assigned`;
    - completed tasks must be reopened before reassignment (409);
    - project admins can also start and submit, so they can stand in for an annotator.
  - **Uploads:**
    - storage keys are `projects/<projectId>/audio/<uuid>.<ext>`, generated by the server; confirming an upload checks the prefix, so one project can't claim another's upload;
    - the task name defaults to the file name without its extension;
    - files that aren't audio are deleted from storage when rejected;
    - upload URLs live 15 minutes and playback URLs 1 hour (env-configurable).
  - **Deletes:** deleting a task or project removes the S3 objects _after_ the database commit. Failures are logged, not fatal; a periodic orphan sweep can come later.
  - **Routing:** task routes under `/projects/:projectId` are nested inside the projects router, so the project is loaded and authorised once. There's a new `GET /projects/:projectId/member-candidates?role=` for the member picker.
  - **Web app:** uploads run one file at a time with progress (XHR); assignment is a native select listing annotator members; destructive actions confirm with `window.confirm` / `prompt`, as Lite did.

### D-051 — Local S3 server: RustFS

- Date: 2026-11-09 · Status: proposed (replaces the owner's MinIO choice, which turned out to be unavailable)
- Context: MinIO stopped publishing community images in October 2025. `minio/minio` and `quay.io/minio/minio` now refuse anonymous pulls, and the repository is archived.
- Options tested (presigned PUT, browser CORS preflight, range GET):
  - **RustFS** passes everything once the bucket has a CORS rule (the same rule real S3 needs);
  - SeaweedFS and S3Proxy didn't come up cleanly with the same setup.
- Decision: `rustfs/rustfs:1.0.4` in `docker-compose.yml` (port 9000). It's used for dev and tests only; production uses real S3.
- Known difference: RustFS doesn't enforce the signed `Content-Type` on presigned PUTs (real S3 does). The API's audio probe still rejects non-audio.

### D-049 — Web app and deployment implementation choices (slice 1)

- Date: 2026-11-09 · Status: proposed
- Decision:
  - **Framework:** Next.js 16 App Router, React 19, TypeScript, in `apps/web`. Linted with the root ESLint config, extended with `@next/eslint-plugin-next` (core-web-vitals) and `eslint-plugin-react-hooks` (React Compiler rules).
  - **Signed-in pages render in the browser.** The refresh cookie lives on the API host (D-044), so the Next.js server can't see it. Route guards are client components: `(app)/layout.tsx` sends signed-out users to `/login` and unapproved ones to `/pending`.
  - **The API URL is read at runtime** from `API_PUBLIC_URL` in the root layout, so one image works in every environment.
  - **Auth client** (`src/lib/api/client.ts`):
    - the access token is held in memory only;
    - a 401 triggers one refresh and a retry;
    - refreshes are deduplicated within a tab and serialised across tabs with `navigator.locks` (fixes D-042's two-tab race).
  - **Session** (`src/lib/session.tsx`) is a TanStack query (`["session"]`) restored from the refresh cookie on load; no effects.
  - **Sign-up then signs in automatically** and lands on `/pending`.
  - **Styling:** Bootstrap 5.3 + bootstrap-icons from npm, plus `src/styles/app.css` ported from Lite (same tokens, header, cards, toasts), with Bootstrap's primary colour mapped to Lite's purple.
  - **Docker:** both images build from the repo root on `node:24-slim` and run as the non-root `node` user. The API image uses `pnpm deploy --prod`; the web image uses Next.js `standalone` output. The API image has a built-in health check.
  - **API changes for hosting:** `TRUST_PROXY_HOPS` (1 behind Dokploy) for correct client IPs; CORS with credentials is limited to `WEB_ORIGIN` (tested).

### D-041 — Schema implementation choices (increment 1)

- Date: 2026-11-08 · Status: proposed
- Decision:
  - **Speaker reference:** `segments(task_id, speaker_id) → speakers(task_id, id)` uses `no action`, not `on delete set null (speaker_id)`, because Drizzle can't express Postgres's column-list `set null`. The database blocks deleting a referenced speaker; the speaker service unassigns those segments first, in the same transaction (D-007). Same guarantee, and it stays visible to Drizzle's snapshots.
  - **Assignee membership** is enforced by the service, not by a foreign key to `project_members`, so completed tasks can keep their assignee after the annotator leaves the project (D-039).
  - **Accounts are never hard-deleted** (they're deactivated), so foreign keys to `users` use `no action`, except tokens, preferences and memberships, which cascade.
  - **Size limits live in the database too:** names 1–200 characters, `rsml` ≤ 20,000, `note` ≤ 2,000, plus range checks on preferences.
  - **Cross-column invariants are CHECKs:**
    - assignee ⇔ status ≠ unassigned;
    - `completed_at` ⇔ completed;
    - `finished_at` ⇔ a job has finished;
    - `previous` ⇔ the revision isn't a create.
  - **Naming:** Drizzle `casing: "snake_case"`, and every constraint and index is named explicitly.

### D-030 — Postgres runtime details

- Date: 2026-11-08 · Status: proposed
- Decision: local Postgres **17** via `docker-compose.yml` (`pnpm db:up` / `pnpm db:down`); `DATABASE_URL` is required, with no default; migrations still run at API boot; connections use a `pg` Pool with an idle-error handler.

### D-042 — Auth implementation choices (increment 2)

- Date: 2026-11-09 · Status: proposed
- Decision:
  - **Pending accounts can sign in.** With an approval-pending account, only `GET /auth/me`, `/auth/refresh` and `/auth/logout` work; everything else is 403 `FORBIDDEN`. Rejected and deactivated accounts get 403 at login and on every request. `FORBIDDEN` was added to `ERROR_CODES`.
  - **The refresh token is itself a signed JWT** (claims: `sub`, `jti` = the `refresh_tokens.id`, `fam` = family). Its separate secret and audience mean it can never be used as an access token. Only its sha256 is stored; claiming a token is one atomic `UPDATE … WHERE revoked_at IS NULL`.
  - **Reuse detection** revokes only that login's family. The user's other devices stay signed in.
  - **Two tabs refreshing at once** would look like reuse. Resolved in the web app (D-049): refreshes are serialised across tabs with the Web Locks API, so the second tab always presents the already-rotated cookie.
  - **Password change** (`PATCH /me/password`) revokes every refresh token, starts a new login, and returns `{accessToken}` plus a new cookie. A wrong current password is 422 `RULE_VIOLATION` (not 401, so the web app doesn't treat it as an expired session).
  - **Accounts can't be created or modified as super admin through the API.** `approve`/`PATCH` accept only `admin|annotator`; actions on a super admin return 409.
  - **Status transitions:**
    - approve: pending|rejected → approved;
    - reject: pending → rejected;
    - deactivate: approved → deactivated (revokes all refresh tokens);
    - reactivate: deactivated → approved;
    - anything else returns 409.
  - **Login** returns one identical 401 for an unknown email or a wrong password, and runs bcrypt against a dummy hash for unknown emails, so timing doesn't reveal which accounts exist.
  - **Passwords:** 8 characters to 72 bytes (bcrypt's limit; longer passwords would be silently truncated). bcrypt cost is 12 (`BCRYPT_ROUNDS`; tests use 4).
  - **Rate limit:** `/auth/register` and `/auth/login` allow 20 requests per 15 minutes per IP (`AUTH_RATE_LIMIT_MAX`), via `express-rate-limit`. No `trust proxy` yet; set that at deploy time behind a proxy.
  - **Logs:** `Authorization`, `Cookie` and `Set-Cookie` headers are redacted from all logs.
  - **Emails** are trimmed and lowercased before storage.

### D-015 — Validation inside controllers instead of a `validate` middleware

- Date: 2026-11-04 · Status: proposed
- Context: in Express 5, `req.query` is read-only, and middleware can't pass parsed types to handlers without casts.
- Decision: controllers call `schema.parse(...)`; `errorHandler` turns `ZodError` into 400 `VALIDATION`.

### D-014 — "No migrations yet" is an empty Drizzle journal

- Date: 2026-11-04 · Status: superseded by `drizzle/0000_initial_schema.sql` (increment 1)

### D-013 — Toolchain versions

- Date: 2026-11-04 · Status: proposed
- Decision: TypeScript **6.0.x**, because `typescript-eslint` doesn't support TypeScript 7 yet; revisit when it does. `@types/node` 22 to match Node `>=22.12`. Express 5, zod 4, Drizzle ORM 0.45, `pg` 8, Vitest 5, ESLint 10, Prettier 3.

### D-012 — Workspace packages ship TypeScript source

- Date: 2026-11-04 · Status: proposed
- Decision: packages export `./src/index.ts` with no build step; `tsx` in dev, `tsup` bundles them into the API, and Next.js will use `transpilePackages`.

### D-011 — Dev and prod runners

- Date: 2026-11-04 · Status: proposed
- Decision: dev runs `node --watch --import tsx`; prod is a `tsup` ESM bundle. Env comes from Node's `--env-file-if-exists` (no dotenv).

### D-010 — Logging

- Date: 2026-11-04 · Status: proposed
- Decision: pino + pino-http, a random `x-request-id` on every response, `pino-pretty` only in development.

---

## Decided

### D-088 — Adding several people, with roles and access

- Date: 2026-12-13 · Status: decided (owner: in both the share window and the Members page; a row per person with Annotator and Reviewer boxes and view or edit; a task has one annotator and one reviewer at a time and any number of viewers); details proposed
- Options: co-editing by several people (not chosen), or edit meaning the task's annotator or reviewer (chosen).
- Decision: member role `viewer` (migration 0016) sees every task read only. `POST /projects/:projectId/members` takes `{members}`; `POST /tasks/:taskId/people` replaces `POST …/viewers`. Both apply the whole list in one transaction.
- Details (proposed): editing a task through the share window adds the person to the project with that role. Admin accounts can only view, or be project admins. A viewer membership alone gives a project admin no password-reset or view-as reach (D-081, D-082).

### D-087 — View-only sharing of single tasks

- Date: 2026-12-13 · Status: decided (owner: single tasks, approved accounts only, read and download; granted by admins and the super admin); details proposed
- Options: a project viewer role, single tasks (chosen), or both; a public link (not chosen).
- Decision: a `task_viewers` table (migration 0015); `GET/POST /tasks/:taskId/viewers`, `GET …/viewer-candidates` and `DELETE …/viewers/:userId`; a fourth project access level, `view`. Viewers play audio, read and download the transcript and see versions and edits, and change nothing.
- Details (proposed): viewers don't see anyone's active time or the Progress tab. Removing a project member removes their shares there. Shares don't give a project admin password-reset or view-as reach over anyone, and a share from a project they don't run narrows it (D-081, D-082). One task is shared at a time.

### D-086 — Default dialect, accent and domain, per project and task

- Date: 2026-12-13 · Status: decided (owner: as in editor.richspeech.org; task with project fallback; set by whoever can edit the task)
- Context: defaults are suggested first when tagging. rsml 3.5.1 has no public option for that; editor.richspeech.org replaces the annotator's private `_cmComplete`.
- Options: copy that override (chosen), or add a public option to rsml and wait for a release.
- Decision: `projects` and `tasks` gain nullable `default_dialect`, `default_accent`, `default_domain`; a task's `null` means the project's. `PATCH /tasks/:taskId/defaults` sets a task's. `apps/web/src/lib/rsmlDefaults.ts` overrides `_cmComplete`, an exception to the no-private-API rule, which also restores accent suggestions and makes the project's code-mixing default work. The RSML file's `[settings]` carries the effective values, only when set; importing a file sets the task's.
- Consequences: an rsml upgrade can break the override silently (suggestions fall back to rsml's order), so check autocomplete when upgrading. Replaces the omission noted in D-069.

### D-085 — Progress per person

- Date: 2026-12-13 · Status: decided (owner: a Progress menu item and project tab; active time, segments, audio, speech and task counts; a period picker and day, week or month grouping; project admins limited to their own projects; others see only themselves); details proposed
- Options: count from existing history (chosen), or also record who verified each segment (not chosen).
- Details (proposed): `GET /progress` and `GET /projects/:projectId/progress`, computed on read from `segment_revisions` and `transcript_versions`; no schema change. Active time is the sum of a person's pauses of up to five minutes between their edits to a task (D-080). Segments and tasks leave out segment creation, so importing a transcript counts as no work; segments count only those that still exist. Verified audio and speech (owner, 2026-12-13) count the segments the person changed that are verified now, using D-073's definitions: speech is their length, audio also includes the silences in the verified stretch from the start of the recording. Who ticked a segment isn't recorded, so everyone who changed it is credited. Submitted counts submits and approvals. Dates follow the viewer's time zone. All time (owner, 2026-12-13) sends no dates; the 366-day limit applies only to a chosen range.

### D-084 — The editor needs a big enough window

- Date: 2026-12-13 · Status: decided (owner: show the notice where the bars cover the text boxes); breakpoints proposed
- Context: the headers, waveform and footer take about 370–590px depending on width, and the segment list gets what is left. At 1280×500 or 480×800 no text box is visible.
- Details (proposed): on the task editor only, a "Use a larger screen" notice covers the page when the window is narrower than 768px, shorter than 600px, or both narrower than 1024px and shorter than 700px (CSS pixels, so zoom counts). At the limit this leaves about one to three lines of text, fewest just above 768px wide. The editor stays loaded underneath, so making the window bigger returns to the same place.

### D-083 — The editor needs a physical keyboard

- Date: 2026-12-13 · Status: decided (owner: show a "Use a larger screen" notice on mobile devices; only devices with a physical keyboard are allowed; for the editor only, not all screens); details proposed
- Details (proposed): the web app gates the task editor page only; every other page works on any device. A device whose main pointer is a mouse or trackpad `(hover: hover) and (pointer: fine)` is allowed. Any other device sees the notice until it presses a letter, number or punctuation key; the notice has no text field, so no on-screen keyboard can send one. That is remembered for the browser tab. Browsers can't report a keyboard directly. The API is not restricted.

### D-082 — Viewing as another user is read only

- Date: 2026-12-12 · Status: decided (owner: admins and super admins can view through a user's view; view only; project admins limited); details proposed
- Who: the super admin for any account but super admins and their own; a project admin for annotator accounts whose every project that admin runs.
- Details (proposed): `POST /users/:userId/view-as` returns an access token carrying the viewer's id and no refresh cookie. Every request with it re-checks that right and allows only GET and HEAD; the editor reports `canEdit: false`. The web app keeps the viewed user's id per browser tab, gets a new token through the viewer's own session, and shows a banner with a way back. Each start is logged.

### D-081 — Password reset links

- Date: 2026-12-12 · Status: decided (owner: an admin creates a link and sends it; limited to that account and time; one hour; new table; same people as D-082); details proposed
- Details (proposed): table `password_resets`, one row per account, holding a hash of a random token, who created it, expiry and use. A newer link replaces the older one. The link is `<web>/reset-password#<token>`; the token stays in the fragment so it doesn't reach server logs. The page shows the account's email, sets the password, signs that browser in and ends the account's other sessions. Without email, anyone holding the link can use it.

### D-080 — Active time per person

- Date: 2026-12-12 · Status: decided (owner: track time per user, not overall); details proposed
- Decision: active time is measured for each person from their own segment edits, adding pauses of 5 minutes or less. Task responses carry `progress.activeByPerson` (`{id, name, activeMs}`); `progress.activeMs` is now the sum of those, and still drives sorting and productivity. The task info dialog and the project progress panel list one line per person.
- Consequences: speaker and metadata edits, listening and reading still don't count. Everyone who can see a task sees each person's time on it.

### D-079 — A version for each editing session

- Date: 2026-12-12 · Status: decided (owner: "all of their edits have to be saved as versions", one version per session); details proposed
- Decision: every editor write (segments, speakers, metadata) marks the task with the editor, their role and the time (`tasks.pending_editor_id`, `pending_editor_role`, `pending_edit_at`). Those edits become a transcript version with the new event `edited` when someone else starts editing, when the same person returns after 5 idle minutes, before a transcript import, when `GET /tasks/:taskId/versions` is read, or before someone else submits or sends back. A submit or send back by the same person covers them with its own version. There is no background job, so the file is written at the first of those events and dated at the last edit.
- Consequences: History can show a version's segments, its raw file, its differences from the latest version (computed in the browser, `packages/rsml-format/src/diff.ts`; pipeline values are compared only between unverified segments) and download it; there is still no restore. A write that ends up changing nothing can leave a version identical to the one before. The export button does not close a session.

### D-078 — A member can be both annotator and reviewer

- Date: 2026-12-12 · Status: decided (owner: several roles per member; the same person may annotate and review one task)
- Decision: `project_members.role` becomes `roles` (an array, never empty). Admin accounts hold `admin`; annotator accounts hold `annotator`, `reviewer` or both. `POST members` takes `roles`, and `PATCH /projects/:projectId/members/:userId {roles}` changes them, unassigning the unfinished tasks of a dropped role. A non-admin sees the tasks assigned to them in either capacity.
- Consequences: D-056's one-role-per-member detail ends. Migrations 0010 (add and backfill) and 0011 (drop the old column).

### D-077 — Task-wide RSML errors and warnings, counted as RichSpeech does

- Date: 2026-12-12 · Status: decided (owner: "see how it was implemented in richspeech/editor and implement the same way"); a deliberate exception to the no-private-APIs rule
- Decision: the editor header shows "N RSML errors" and "N RSML warnings" totalled over every segment, each a button that jumps to the first affected segment. They are counted by a detached annotator's private `_findIssues(text)` (rsml 3.5.1 has no public validator), built from the project's tag sets, over the segments' saved text and recomputed as they change (`lib/rsml.ts`, `useRsmlIssues.ts`). If the method is missing the buttons hide.
- Consequences: a new rsml release can remove `_findIssues` and hide the counts without failing the build; the fix is a public validator in rsml. Unlike RichSpeech, the jump selects the segment but does not select the offending text.

### D-076 — Use the published rsml 3.5.1; tag-set rules live in `rsml-format`

- Date: 2026-12-12 · Status: decided (owner: use the latest npm version, rewrite what it needs, don't change the rsml package)
- Context: npm now has rsml 3.5.1. It has no `rsml/core`, no types, no `VERSION`, no `onChange` and no editor setters, and its UMD file can't be loaded in Node, so the API can't use its tag-set methods.
- Decision: `apps/web` installs `rsml` 3.5.1 from npm and the vendored tarball is deleted (D-065 ends). The tag-set rules the API and web took from `rsml/core` (defaults, categories, validate, add, remove, usage counts, tag patterns) are now `packages/rsml-format/src/vocabulary.ts` and `tags.ts`; `apps/api` no longer depends on rsml. `RSML_VERSION` is a constant in contracts, and a test checks it against the installed package. A test also evaluates the installed `rsml.js` and checks our categories and defaults still equal its own. The page loads rsml as a script from `public/rsml/rsml.js` (copied by `next.config.ts`, like MathJax) because the bundler rewrites its runtime CodeMirror imports. The editor learns of edits with a `MutationObserver` on the preview plus `getValue()`.
- Consequences: gone with 3.5.0's options: the project's code-mix preference boost, accent completions, and the status line option (it still shows when there are errors); the project's default code-mixing language is stored but unused by the editor. 3.5.1 keeps Normalized/Verbatim and Hide disfluencies per preview, so the header switches (saved in preferences) stay global by setting each preview's own toggles when it opens and when they change, with the per-preview toolbar hidden by CSS (owner: global, not per segment). A real global option would need a new rsml release.

### D-075 — WER aligns the whole transcript

- Date: 2026-12-11 · Status: decided (owner: switch to whole-transcript alignment, after per-segment drafts left 23 of 30 verified segments uncompared)
- Decision: `tasks.draft_text` keeps the spoken words of the latest imported file that had no verified cue; `segments.draft_rsml` is dropped (migration 0009). After every change to segment text or order, the current words are aligned against the whole draft and each segment gets its share of draft words and errors. Replaces the per-segment drafts of D-073; the averages are unchanged.
- Consequences: every verified segment and minute counts, however the audio is re-cut. Long transcripts are aligned between runs of words that occur once on both sides, which can overcount by under 1% of the errors. The task table also uses the full window width.

### D-074 — The API redeploys on every push

- Date: 2026-12-11 · Status: decided
- Decision: the API application has no watch paths, so any push to `main` rebuilds it. The web application keeps its watch paths.
- Consequences: replaces D-043 for the API. A web-only or docs-only push now restarts it.

### D-073 — Word counts, segment WER and Continue

- Date: 2026-12-11 · Status: decided (owner: add them; compare per segment); the edge rules below are Claude's, awaiting review
- Decision: `segments` keeps `words`, `draft_rsml`, `draft_words` and `word_errors`, updated on every text write. The draft is the imported text of each unverified cue. Words are the spoken words of the RSML (rsml-bench's rule). Task `progress` adds words, verified words, compared segments, the mean WER of verified segments with a draft, and words Δ once everything is verified. Merging joins two drafts; split and new segments have none. At start-up the API counts older segments and takes drafts from the latest import. Continue opens the last task opened in this browser, or the next unfinished one.
- Consequences: unlike rsml-bench, WER does not follow words moved across segment boundaries.
- Added 2026-12-11 (owner): "Avg. Segment WER" is that mean; "Avg. Minute WER" pools the compared segments by the minute of audio they start in, takes errors over words for each minute, and averages the minutes (`minuteWer`, `comparedMinutes`).

### D-072 — Segment values are fields, and task progress

- Date: 2026-12-11 · Status: decided (owner: pipeline values are separate fields, never inside `note`, in all files; show everything rsml-bench shows); the shape and measures below are Claude's, awaiting review.
- Decision: a note made only of `key=value; key=value` is read as segment fields and the note left empty; migration 0007 does the same to stored segments. Task responses carry `progress`, computed on read: segment, transcribed, verified, flagged and speaker counts; speech and verified speech time (overlaps once); verified audio (the verified opening with its silences, then later verified segments); and active time (pauses of up to 5 minutes between segment edits).
- Consequences: no new columns. Version files already in storage keep the old form; restoring one converts it.

### D-071 — Segment values from the RSML file, task summaries and editable metadata

- Date: 2026-12-11 · Status: decided (owner: keep the file's values, summarise them per task with min and max, drop them from verified segments, keep the footer and make it editable); the storage shape and edge rules below are Claude's, awaiting review
- Context: InRichBench files put pipeline values on every cue's metadata line (`vad_conf`, `asr_conf`, …), and D-067 dropped them.
- Decision: `segments.attributes` (json) keeps those pairs. A file writes them back on unverified segments only. Task responses carry `scores`, the mean, min and max of every numeric value over all segments, computed on read. `tasks.metadata` is now `json` so the footer keeps its order, and `PUT /tasks/:taskId/metadata` replaces it, under the same rules as other editor writes. Splitting or merging a segment drops its values. At start-up the API reads values and footer back from the latest imported file for segments that predate this.
- Consequences: replaces D-067's "drops unknown keys" and its limits (now 100 keys, values to 1000 characters, empty values kept). Verifying keeps the values in the database, so unverifying brings them back in the file.

### D-070 — Math in the RSML preview, with MathJax served by the web app

- Date: 2026-12-11 · Status: decided (owner)
- Context: the RichSpeech editor renders `$…$` and `$$…$$` inside the normalized part of a tag.
- Decision: the web app depends on `mathjax` 4.1.3 and serves it itself, with its fonts, instead of loading it from a CDN. It is fetched only when a preview contains math.
- Consequences: `next.config.ts` copies the needed files into `apps/web/public/mathjax/` (ignored by git) whenever Next loads its config.

### D-069 — RichSpeech editor parity: what was ported and what was left out

- Date: 2026-12-11 · Status: decided (owner)
- Context: bring the editor up to `richspeech/editor` 1.1.6 without changing rsml.
- Decision: ported the ±2 s seek shortcut, speaker colours, the Insights popup (counted in the browser, replacing the designed `/insights` endpoint), the About section and math rendering; Import moved into the editor's Settings drawer; the importer also reads `# Rich Speech Editor config` blocks.
- Consequences: left out, because they need new public rsml features: toolbar totals of RSML errors and warnings, and default dialect, accent and domain. Also not included: link import and automatic segmentation.

### D-068 — Download a task's transcript as RSML

- Date: 2026-12-11 · Status: decided (owner)
- Context: D-057 saved RSML files at each submit and offered no export button.
- Decision: `GET /tasks/:taskId/export` returns the current transcript as `.rsml`, for anyone who can open the task, completed ones included. RSML only, no SRT. Downloaded and submitted files carry the task's `[metadata]`.
- Consequences: replaces D-057's "no export button" and settles the per-task half of D-034; the whole-project zip stays open. Per-cue pipeline keys (`vad_conf`, …) are not stored, so they are not written.

### D-067 — Task filters and sorting, from the RSML file's `[metadata]`

- Date: 2026-12-11 · Status: decided (owner: filter and sort by the uploaded file's metadata); the storage shape below is Claude's, awaiting review
- Context: admins and annotators need to filter and sort a project's tasks. InRichBench `.rsml` files describe each recording in a `[metadata]` section, and add pipeline keys (`vad_conf`, `asr_conf`, …) to each cue's metadata line.
- Decision: `tasks.metadata` (jsonb) holds the file's `[metadata]` pairs and is part of the task response. Filtering and sorting happen in the browser over the full task list, which isn't paginated; the choice is kept in the page address. The reader accepts and drops unknown keys between `flagged=` and `note=` on a cue's metadata line.
- Consequences: tasks imported before this have no metadata, and files with the extra keys put the whole metadata line into the segment text; importing those files again repairs both. Submitted `.rsml` files don't carry the pipeline keys over (`[metadata]` is carried since D-068).

### D-066 — Public API docs pages in the web app

- Date: 2026-12-11 · Status: decided (owner)
- Context: the API needed readable documentation that can be opened without an account.
- Decision: the web app serves public pages at `/docs` and `/docs/reference` from `docs/api.md` and `docs/openapi.json`, for now; they may move to RichSpeech later. `docs/security-audit.md` stays in the repository only. Its findings are not being fixed now.
- Consequences: the web image carries the two docs files, and the web app's watch paths include them (add them in Dokploy). The pages use a small markdown renderer for the subset `api.md` uses, so no dependency was added. `openapi.json` was generated once from the contracts schemas and is not regenerated automatically. Like the rest of the app, the pages ask search engines not to index them.

### D-065 — Ship rsml 3.5.0 inside the repo until it is on npm

- Date: 2026-12-02 · Status: decided (owner); ended by D-076
- Context: BhashaCheck needs rsml 3.5.0 (`rsml/core` and the editor's public options). It is merged and tested on OpenBhasha/RSML branch `feat/3.5.0-core` (PR #12), but the review and npm release will take a while, and deployment is urgent. Docker builds can't reach the local `../rsml` folder the apps pointed at.
- Options: a vendored tarball (`npm pack` output committed in the repo) / a git dependency on the pushed commit / copying rsml's source in as a workspace package. Which build: the branch before merging rsml's `main` (`850d76c`) / the merged build (`bcd47cd`).
- Decision: the **vendored tarball of the merged build**: `vendor/rsml-3.5.0-8ff0ba0.tgz`, exactly what `npm publish` would upload, installed by both apps as `file:../../vendor/rsml-3.5.0-8ff0ba0.tgz` (the lockfile pins its sha512). `8ff0ba0` is the merge (`bcd47cd`) plus a fix found while testing: Next.js's bundler broke rsml's runtime CodeMirror import, so the editor had fallen back to a plain textarea since the 3.5.0 build; the imports now carry `/* webpackIgnore: true */`. Both Dockerfiles copy `vendor/` before installing; both apps watch `vendor/**`.
- Consequences: a temporary deviation from installing packages from the registry. When rsml 3.5.0 is published, both apps switch to `"3.5.0"` and `vendor/` goes (steps in `vendor/README.md`). The merged build includes rsml `main`'s "Speaker 1:" label on plain text in every segment preview, which can mislead in BhashaCheck; an option to turn it off is proposed to the rsml owner.

### D-064 — Bulk upload of recordings with their transcripts

- Date: 2026-11-30 · Status: decided (owner)
- Context: admins need to create many tasks at once from audio files and `.rsml` / `.srt` files that share a name (`lecture_01.wav` + `lecture_01.rsml`). Today the upload panel takes several audio files but handles them one by one, and a transcript can only be imported afterwards, inside the editor.
- Options: scale (tens / hundreds / thousands per batch); orchestration (browser pipeline / server batch job / one ZIP); the files' project settings (never apply, warn / apply the first file's / apply each); keep the imported file as a version (yes / no).
- Decision:
  - **scale:** tens of pairs per batch (up to about 100), uploaded by an admin from their computer;
  - **browser pipeline:** the browser pairs the files, uploads each audio straight to storage, then makes one call that creates the task and imports its transcript atomically; no server-side job machinery;
  - **project settings are never applied** by a bulk upload; rows whose file uses tags or a code-mixing language the project lacks get a warning;
  - **provenance:** each task's transcript is kept as its first version, a new event `imported`, with the original file stored byte for byte.
  - **UI (owner's design):** the admin selects all audio and transcript files at once; the panel matches them by name into a table, one row per name. A missing file leaves a slot in its cell: "+ Add" for that row's file, and for a missing transcript also "No transcript". Problems show in the row with Replace or ×. Upload is enabled only when every row is ready; the same table then shows each row's progress;
  - **existing names:** a row whose name matches a task already in the project is flagged, with "Upload anyway" or ×;
  - **the editor's Import button** also saves an `imported` version;
  - **ffmpeg cap:** at most 2 ffmpeg runs at once per API process (`FFMPEG_CONCURRENCY`, default 2).
- Details (approved with the plan):
  - pairing by file name without the extension, case-insensitive; audio in the formats accepted today, transcripts `.rsml` or `.srt`; two audio files or two transcripts for one name make the row a conflict to fix;
  - transcripts are parsed in the browser before upload (with `packages/rsml-format`): a file that doesn't parse, has no cues, or is over 5 MB marks its row; tags or languages the project lacks add a warning;
  - three rows upload at a time; failed rows can be retried; leaving the page mid-batch asks first; at most 100 rows per batch;
  - `POST /projects/:projectId/tasks` takes an optional `transcript: {fileName, text}`: after the audio check and peaks, the original file is stored as `v0001.rsml`, then one transaction inserts the task, speakers, segments (with revisions) and version 1 (`imported`, message `Imported from <file name>`, author = the uploader); any failure leaves no task and removes the stored file. The response adds `transcript: {segmentsImported, warnings}`;
  - the transcript import rules are shared by bulk upload and the editor's Import (clamping, short segments dropped, unknown speakers unassigned, all with warnings); bulk upload never applies project settings;
  - tasks start unassigned; assigning a whole batch and sweeping orphaned uploads are later work.
- As built (2026-11-30), differences from the details above:
  - the original transcript is stored at `projects/<p>/transcripts/<task>/imports/<uuid>.rsml` rather than `v0001.rsml`: it is written before the transaction, when the version number isn't known yet for the editor's Import. Its version row points there; download names are still `<task>-v0001.rsml`;
  - there's no tag-set warning before upload, because files BhashaCheck exports always carry their tag sets and would all be flagged. The server's warning appears on the row after upload, only when the file really differs from the project;
  - the create call also sends the row's name, so a recording added through a slot is named after its row;
  - the web app has no test runner (adding one is a dependency decision), so the pairing rules were checked in a headless browser run rather than unit tests.

### D-062 — Version history for RSML files

- Date: 2026-11-26 · Status: decided (owner); plan details proposed, awaiting approval
- Context: each submit overwrites `transcripts/<task>/<stage>.rsml`, so a send-back and resubmit loses the earlier file. Per-edit history exists per segment (`segment_revisions`), but not whole-file versions.
- Options: numbered write-once files + index table / S3 bucket versioning / a git repository per project / snapshots in Postgres / a history log inside the file.
- Decision:
  - **numbered write-once files plus an index table**: every commit writes a new `.rsml` that is never overwritten and a `transcript_versions` row;
  - **commits on** submit (including approve), send back, and restore; not on reopen (nothing changes);
  - each commit records its **author** and the **credited annotator and reviewer** (ids and names copied at that moment), plus an **optional message**;
  - **UI:** a timeline list, newest first; a cue-by-cue compare view; **restore by admins only**, as a new version on top (history is never rewritten).
- Details (approved 2026-11-26; slice 1 built):
  - `transcript_versions` row per commit: number (1, 2, 3… per task), stage, event (`submitted`, `approved`, `sent_back`, `restored`), author id/name/role (`annotator`, `reviewer`, `admin`: admin when the person isn't the stage's worker), credited annotator and reviewer ids and names, message (≤ 500 characters), `restored_from`, storage key, SHA-256, the previous version's SHA-256, size, and segment / verified / flagged / speaker counts;
  - files at `projects/<p>/transcripts/<task>/v0001.rsml`, written once; they end with `[annotation]` then a `[version]` section (number, event, stage, created_at, author, message, parent_sha256), which Lite and our importer skip;
  - the stage files `<stage>.rsml` are no longer written; `pnpm transcripts:versions` registers existing ones as the first versions (author = that stage's worker, message says so);
  - submit, approve and send back take an optional `{message}`; the row and file text are prepared in the submit transaction, the file is uploaded after it, and a failed upload removes the row and undoes the transition;
  - `GET /tasks/:taskId/versions` and `GET /tasks/:taskId/versions/:number` (with a signed download link named `<task>-v0003.rsml`) for anyone who can open the task;
  - deleting a task or project removes everything under its transcripts prefix;
  - compare (slice 2) uses our own LCS over cues, then word-level, computed on the server; restore (slice 3) is admin-only and creates a new version.

### D-061 — Annotator credits in RSML files; flags stay per segment

- Date: 2026-11-26 · Status: decided (owner); details proposed
- Context: submitted `.rsml` files didn't say who did the work. Lite reads everything after `note=` on a cue's metadata line as the note, and skips config sections it doesn't know.
- Options: a new section in the config block / extra fields on every cue line. Credit the annotator only / the annotator and the reviewer.
- Decision:
  - a new `[annotation]` section, last in the config block: `annotator_id` and `annotator_name` in both stage files; `verification.rsml` adds `reviewer_id` and `reviewer_name`. Lite ignores it; our parser skips it instead of reading it as a tag set;
  - flags are already per segment (`segments.flagged` and `note`, one pair per cue); no change, now pinned by tests.
- Details (proposed):
  - the people are the task's assigned annotator and reviewer at submit, not whoever pressed Submit (an admin may submit on their behalf); an unset person is written as empty values;
  - names are copied in when the file is written, flattened to one line; a later rename doesn't change old files;
  - importing a file ignores its `[annotation]` section;
  - files without credits (Lite's) are still written byte for byte as before.
- Consequences: `RsmlConfig` gains optional `annotation`; the transcript document carries it from the workflow's submit.

### D-060 — Server-side waveform peaks and streamed audio

- Date: 2026-11-23 · Status: decided (owner); details proposed
- Context: the editor downloaded the whole recording and decoded it in the browser before showing anything. A 32-minute, 342 MB WAV took 15 s in Firefox and 3 s in Chrome, used about 1.5 GB of memory, and grew with length. In dev, React Strict Mode started the load twice without cancelling the first, and in Firefox the second download never finished, so the editor stayed on "Loading audio…".
- Options: keep decoding in the browser and fix the loader / compute peaks on the server and stream the audio. Peaks source: ffmpeg for every format / plain Node for WAV only. Record: nullable column / key derived and checked in S3. Expiring URLs: refresh on error / longer TTL. Tasks without peaks: browser fallback + backfill script / generate on first open.
- Decision:
  - **Peaks on the server, audio streamed:** the owner asked for the standard approach. ffmpeg decodes every upload format (mono, 16 kHz, as the VAD pipeline will) and the API writes peaks in the BBC audiowaveform JSON v2 layout (8-bit min/max pairs, 64 samples per pixel, so 250 per second), gzip-encoded, at `projects/<projectId>/peaks/<uuid>.json` beside the audio. The editor gives wavesurfer the peaks and duration and streams the audio through the media element; nothing is downloaded or decoded up front.
  - **Record:** nullable `tasks.audio_peaks_key` (migration `0002_audio_peaks`). The editor aggregate's `audio` becomes `{url, expiresAt, peaksUrl | null}`.
  - **Expiring URLs:** new `GET /tasks/:taskId/audio` (anyone who can open the task) returns fresh links; the editor calls it when playback fails and resumes at the same position (at most every 30 s).
  - **No peaks:** the editor falls back to downloading and decoding in the browser, now cancelled properly on unmount. `pnpm audio:peaks` generates peaks for existing tasks.
- Details (proposed):
  - peaks are generated while confirming the upload (`POST /projects/:projectId/tasks`), outside any transaction; ffmpeg reads a 15-minute internal signed URL. A failure (ffmpeg missing, undecodable file, 10-minute timeout) is logged and the task is created without peaks;
  - ffmpeg runs through `spawn` with an argument array and no shell, so its PCM output streams instead of being buffered whole as `execFile` would; signed URLs are stripped from its error output before logging;
  - `FFMPEG_PATH` (default `ffmpeg`) configures the binary; the API image installs Debian's ffmpeg;
  - peaks are deleted with their task or project.
- Consequences: ffmpeg arrives in the API image ahead of slice 6 and must be installed for local development and tests. New `waveforms` service, `storage.presignInternalRead` and `storage.putBytes`, `tasks.audioLinks` and `tasks.generateMissingPeaks`.

### D-059 — Transcript import (slice 5)

- Date: 2026-11-23 · Status: decided (owner); details proposed
- Context: tasks must start from an existing `.rsml` / `.srt` file (e.g. `english_001.rsml`), as in Lite's setup screen. Lite was single-user: anyone could import at any time, the file's config replaced every setting, and existing segments were overwritten without asking (Lite bug 12).
- Options: who imports (admins + transcriber / admins only / anyone who can edit); the file's project-level config (apply for admins, else report / never apply / ask per import); upload body (JSON text / multipart); UI (setup screen + editor button / setup screen only / also pair files on upload).
- Decision:
  - **Who:** the super admin and project admins at any stage before completion; the assigned annotator during transcription. Reviewers can't import (403 during verification for anyone but admins). A completed task is 409, as for every edit.
  - **Consent:** importing into a task that has segments needs `replaceExisting: true`, otherwise 409.
  - **Config:** the speaker roster always goes onto the task. Tag sets and the default code-mixing language are project settings: applied only when an admin imports, all or nothing; for an annotator they are left alone and the response warns when they differ.
  - **Body:** JSON `{text, replaceExisting}` on `POST /tasks/:taskId/transcript-import` (replaces design §5's multipart); the file may be up to 5 MB, and this route alone accepts a 10 MB body.
  - **UI:** Lite's setup screen (dropzone) when a task has no segments, plus an Import button in the editor toolbar that confirms before replacing.
- Details (proposed):
  - one transaction under `tasks.edit`: delete all segments (a `delete` revision each), replace the roster (`next_speaker_id` only rises, to the highest imported id + 1), insert the segments (a `create` revision each, in batches of 500), then the project config;
  - a file without a `[speakers]` block keeps the task's roster; speakers named only by an older file's per-cue `speakers=` field are added by id;
  - speaker genders outside `male/female/other/unspecified` become `unspecified`, invalid language codes become empty, each with a warning; a `primary` id not in the roster becomes unassigned with a warning; a plain SRT's segments get speaker 1 if it exists;
  - times are clamped to the audio, and segments that end up shorter than 20 ms are skipped with a warning; a segment over the text (20 000) or note (2 000) limits fails the whole import with 422; a file with no cues is 422;
  - tag sets go through `rsml/core`: invalid tag names and codes are skipped with a warning (as Lite's importer does), a name registered in two sibling categories rejects the config (`configError`) while the segments still import; a category that ends up equal to rsml's defaults stays un-customized; unknown categories are skipped; the speaker roster is kept even when the tag sets are rejected;
  - `configApplied` is true when an admin's import applied the file's project settings (even if nothing changed).
- Consequences: `packages/rsml-format` gains the reader (`parseTranscript`, `parseConfig`, `parseTimestamp`), which round-trips Lite's files byte for byte. New `transcriptImport` module; small `tx`-taking helpers on the segments, speakers, tasks, tagSets and projects services.

### D-058 — RSML tag sets (slice 5)

- Date: 2026-11-22 · Status: decided (owner)
- Context: Lite edits the tag vocabulary in the browser through two hidden `RSMLAnnotator` instances (one holding the project's tags, one reading rsml's defaults). That's a workaround (`CLAUDE.md` §11), and in a multi-user app the server must validate tags itself. Other problems in Lite's version:
  - map codes (entities, languages, dialects, domains) aren't validated at all by rsml's `add()`, so Lite can save a code such as `my code` that breaks `#CODE[…]` syntax and that its own importer then drops;
  - new accent ids have invalid characters silently stripped (`my id` becomes `myid`) instead of being rejected;
  - removing a tag still used in segments happens silently; those tags turn "unrecognized" everywhere;
  - "Reset to defaults" replays one remove/add per entry instead of simply dropping the customisation;
  - each save writes the whole project state, so two people editing tags would overwrite each other.
- Decision:
  - **Rules and defaults come from a new browser-free `rsml/core` export in the rsml library** (Step 0): default tag lists per category, the same add/remove validation as `RSMLAnnotator.add()`/`remove()` (name syntax, the one-namespace rule across sibling categories), code validation for map categories, and `VERSION`. The server validates every change with it; the browser keeps using `RSMLAnnotator`.
  - **Who edits:** project admins and the super admin, on the project's Settings page and in the editor's settings drawer. Annotators and reviewers see the tag lists read-only in the drawer.
  - **Accents** stay an app-level category stored with the other tag sets. Ids must be letters, digits, `-` or `_`; invalid ids are rejected with a message, never altered.
  - **Removing a tag still in use** first shows how many segments in the project use it (and in how many tasks) and asks for confirmation.
  - Changes are per entry (`POST :category/entries`, `DELETE :category/entries/:value`, `POST :category/reset`, as in design §5), so concurrent edits don't overwrite each other; "reset" removes the customisation, so the category follows rsml's defaults again.
- Consequences: slice 5 starts with Step 0 in the rsml repo (cloned at `../rsml`).
- Implementation (2026-11-22, details proposed):
  - **rsml 3.5.0** (in `../rsml`, owner to publish): source split into `src/` with a browser-free `src/core/` (defaults, `addEntry`/`removeEntry` with the existing rules, a new code rule matching the parser, `findTagUses`/`countEntryUses`, `VERSION`); esbuild (dev) builds `rsml.js` (same UMD), `rsml.cjs`, a real ES module `rsml.esm.js`, and `core.js`/`core.cjs`; TypeScript declarations; node:test tests. Fixes `require("rsml")` crashing in Node. New editor options `renderMode`, `hideDisfluencies`, `toolbar`, `alwaysShowStatus`, `onChange`, `preferredLanguage`, `accents` and setters; kept out of `opts` so Lite, which lists `opts` keys as categories, keeps working.
  - **API:** `modules/tagSets` — `GET /projects/:projectId/tag-sets` (members), `POST :category/entries`, `DELETE :category/entries/:value`, `POST :category/reset` (admins; return the full tag sets), `GET :category/entries/:value/usage` (admins; `{segments, tasks}`). Each change locks the project row. Overrides are stored as before in `projects.tag_overrides`, with `accents` as one more key; an absent category means rsml's defaults. Removing an entry that isn't there is 404; rsml rejections are 422 with rsml's message.
  - **Web:** a shared `TagSetsPanel` (Lite's `.rsml-cat` markup) on the project Settings page and in the editor's settings drawer; read-only for non-admins. Removing a tag in use asks first, with the segment and task counts. Changes update open editors (their rsml instances are rebuilt with the new vocabulary).
  - **Until 3.5.0 is published**, both apps install rsml from a tarball in `vendor/` (D-065, which replaced the earlier `file:../../../rsml/npm-package` link the Docker builds couldn't see).

### D-057 — RSML files are saved to S3 at each stage submit

- Date: 2026-11-19 · Status: decided (owner, relaying the senior engineer); details proposed
- Context: the engineer asked for no export button; the RSML file is saved next to the audio instead.
- Decision: when a stage is submitted, the API writes that stage's transcript to `projects/<projectId>/transcripts/<taskId>/<stage>.rsml` (`transcription.rsml`, then `verification.rsml`). A resubmit after a send-back or reopen overwrites the file.
- Details (proposed):
  - the file is built by `packages/rsml-format` (`buildRsml`), a port of Lite's `srt.js` + `configText.js` writer whose output is byte-identical to Lite's for the same input (fixture test), except that times are integer ms, so Lite's `,1000` timestamp bug can't happen;
  - the snapshot is read inside the submit transaction, under the task lock, so it's exactly what was submitted; the S3 write happens after commit (`CLAUDE.md` §7);
  - if the write fails, the submit is undone with a guarded update and the API answers 500 `INTERNAL` "The RSML file couldn't be saved, so the task wasn't submitted";
  - the config block lists the project's full effective tag sets (rsml's defaults plus the project's changes) and its accents, as Lite's export does (since D-058);
  - `[versions] rsml` and `/meta`'s `rsmlVersion` come from `rsml/core`'s `VERSION`; a test checks the web app runs the same version;
  - deleting a task or project also deletes its transcript files.

### D-056 — Project stages: transcription, then verification by a reviewer

- Date: 2026-11-19 · Status: decided (owner, relaying the senior engineer); details proposed
- Context: the engineer asked for stages, "for now annotator transcription and expert verification".
- Decision: every task goes through two stages. The "expert" is a **per-project reviewer**: an annotator account that an admin adds to the project with the member role `reviewer`. No new account type.
- Details (proposed):
  - `project_members.role` (`admin` | `annotator` | `reviewer`); admin accounts join as admins, annotator accounts as annotators or reviewers (422 otherwise). Project access follows the member role: `manage`, `annotate` (tasks assigned to them) or the new `review` (tasks they review);
  - `tasks.stage` (`transcription` | `verification`) and `tasks.reviewer_id`; `status` is the current stage's status. CHECKs: the stage's worker is set exactly when the status isn't `unassigned`, and only a verification task can be `completed`;
  - flow:
    - assign annotator → start → submit, which moves the task to verification (`assigned` if a reviewer is already set, else `unassigned`);
    - assign reviewer (allowed any time before completion) → start → submit, which completes the task;
    - the reviewer or an admin can **send back** a task in verification: it returns to transcription, assigned to the same annotator;
    - an admin **reopens** a completed task: it returns to verification, assigned to the same reviewer;
  - the transitions live in a new `workflow` module (`/assign`, `/assign-reviewer`, `/start`, `/submit`, `/send-back`, `/reopen`); the `tasks` module keeps the resource and the edit lock;
  - removing a reviewer from a project returns their unfinished reviews to the queue and clears them from tasks still in transcription;
  - migration `0001_project_stages` backfills existing members with their account role and moves tasks completed under the old single-stage model to verification, awaiting a reviewer.

### D-055 — Autosave: per-field saves

- Date: 2026-11-19 · Status: decided (owner)
- Decision: each change is saved on its own: text about 500 ms after typing stops; times, speaker, verified and flag at once. The cache updates optimistically; saves are queued per segment so they can't arrive out of order; a server reply is applied only if nothing newer was typed; pending saves are flushed before merge, split, add, delete, verify all and every stage transition; closing the tab with unsaved changes warns. The toolbar shows Lite's "Saving... / All changes saved / Save failed".

### D-054 — Editor libraries and the rsml public-API gaps

- Date: 2026-11-19 · Status: decided (owner, relaying the senior engineer)
- Decision:
  - `wavesurfer.js` **8.1.0**, the latest release (Lite used 7; the regions, timeline, drag-selection and `loadBlob` APIs it relies on are unchanged), and `rsml` **3.4.0**, pinned exactly. No other editor libraries: **no MathJax**, so `$…$` shows as text in previews;
  - rsml is used exactly as published, through its public API only. Since rsml 3.5.0 (D-058) its public options restore Lite's global Normalized/Verbatim and hide-disfluencies switches (saved in preferences), the code-mix boost (the project's default code-mixing language), accent completions and the always-visible status line; edits arrive through `onChange`;
  - edits are observed with a `MutationObserver` on the preview element we pass in, plus `getValue()`; completed tasks use `disableCodeMirror` on a read-only textarea;
  - the speaker modal's language list is the project's effective languages from `rsml/core`, plus any language a speaker already uses.
- Consequences: Turbopack bundles rsml's UMD file as a browser script, so its default export works as is (checked in the production build).

### D-037 — Who can edit a task

- Date: 2026-11-19 · Status: decided (owner)
- Decision: the current stage's worker (the annotator during transcription, the reviewer during verification), the project's admins and the super admin. Every edit is recorded in revisions with its author (D-028). Others who can see the task get it read-only (403 on writes).

### D-050 — Reading audio duration: music-metadata

- Date: 2026-11-09 · Status: decided
- Decision: on task creation, the API streams the object from S3 into `music-metadata` (pure JS) to verify it's audio and read its duration (WAV, MP3, FLAC, OGG/Opus, M4A, WebM). No ffmpeg needed until auto-segmentation (slice 6) brings it into the API image.

### D-035 — Audio storage: S3 with presigned direct upload

- Date: 2026-11-09 · Status: decided
- Decision: audio lives in S3, reached only through `src/lib/storage.ts` (AWS SDK v3).
  - **Upload:** the API issues a short-lived presigned PUT, the browser uploads straight to S3, and the API confirms by probing the object.
  - **Playback:** presigned GET URLs that support range requests.
  - **Bucket setup:** `pnpm storage:setup` creates the bucket and applies the CORS rule for `WEB_ORIGIN`.
  - **Local dev and tests** use an S3-compatible container (D-051).

### D-033 — What annotators can see

- Date: 2026-11-09 · Status: decided
- Decision: annotators see the projects they belong to and, within them, only tasks assigned to them. Anything else returns 404.

### D-048 — Frontend libraries

- Date: 2026-11-09 · Status: decided
- Decision: TanStack Query for server data; react-hook-form + zod (the shared contract schemas) for forms; react-select styled like Bootstrap for searchable dropdowns (replaces Lite's jQuery + select2; added when the first searchable dropdown is built).

### D-047 — Build order: vertical slices

- Date: 2026-11-09 · Status: decided
- Decision: each slice delivers a backend increment together with its UI and is deployable. Slice 1 is the auth screens and user admin. Then come projects and members, tasks and upload, the editor, import/export, and VAD.

### D-046 — UI port: faithful, Bootstrap 5

- Date: 2026-11-09 · Status: decided
- Decision: rebuild Lite's interface as React components with Bootstrap 5 and Lite's own CSS, so annotators keep the editor they know.

### D-045 — Web and API on two subdomains

- Date: 2026-11-09 · Status: decided
- Decision: `app.<domain>` serves the web app and `api.<domain>` the API. They must share a parent domain (same-site), so the `SameSite=Lax` refresh cookie works; CORS with credentials allows only `WEB_ORIGIN`.

### D-044 — Deployment target: Dokploy

- Date: 2026-11-09 · Status: decided
- Decision: the API and web app are deployed as two Dokploy applications with Dockerfile builds, plus a Dokploy-managed PostgreSQL. Setup: `docs/deploy.md`.

### D-043 — Monorepo with Dokploy watch paths

- Date: 2026-11-09 · Status: decided
- Context: a commit to the monorepo shouldn't redeploy both apps.
- Decision: keep one repository. Each Dokploy app watches only its own folder plus shared files (`apps/api/**` or `apps/web/**`, `packages/**`, lockfile and root configs), so unrelated commits don't redeploy it. Keeping one repo preserves the shared `@bhashacheck/contracts` package.

### D-038 — The super admin is seeded from environment variables

The last rule about the API is replaced by D-099.

- Date: 2026-11-09 · Status: decided
- Decision: `SUPER_ADMIN_EMAIL` + `SUPER_ADMIN_PASSWORD` (+ optional `SUPER_ADMIN_NAME`) are read at boot, after migrations. If no account has that email, an approved super admin is created. If one exists without the role, it is promoted. The password is **never overwritten** on later boots, so a password changed in the app survives restarts. The API can never create or change a super admin. Without these variables, the server logs a warning when no super admin exists.

### D-036 — Password hashing: bcrypt

- Date: 2026-11-09 · Status: decided
- Decision: `bcrypt` (native, with prebuilt binaries) at cost 12. Passwords are limited to 72 bytes.

### D-029-a — Token details

- Date: 2026-11-09 · Status: decided
- Decision:
  - **Signing:** both tokens are JWTs signed with `jsonwebtoken`, HS256, with separate secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`).
  - **Access token:** 15 minutes, sent as `Authorization: Bearer`, held in memory by the web app.
  - **Refresh token:** 30 days, in the httpOnly SameSite=Lax cookie `bhashacheck_refresh` (Secure in production), scoped to `/api/v1/auth`; stored hashed; rotated on every refresh. Reusing a revoked token revokes that login's family.
  - **`requireAuth`** re-reads the user's status and role from the database on every request.

### D-040 — Git workflow

- Date: 2026-11-08 · Status: decided
- Decision: increments are committed straight to `main` on `github.com/OpenBhasha/BhashaCheck-RSML`, with no feature branches or PRs. Line endings are LF everywhere (`.gitattributes`).

### D-039 — Removing an annotator from a project

- Date: 2026-11-08 · Status: decided
- Decision: their unfinished tasks (assigned or in progress) go back to `unassigned` in the same transaction; completed tasks keep them as the assignee.

### D-032 — Where tag sets, the code-mixing language and speakers live

- Date: 2026-11-08 · Status: decided
- Decision: tag-set customisations and the default code-mixing language are per project; the speaker roster is per task.

### D-029 — JWT access + refresh tokens

- Date: 2026-11-08 · Status: decided · Supersedes the session part of D-002
- Decision: authentication uses short-lived JWT access tokens and long-lived refresh tokens, as in the reference spreadsheet. Details: D-029-a.

### D-028 — Segment revision history

- Date: 2026-11-08 · Status: decided
- Decision: every saved change to a segment (text, times, speaker, verified, flag, note, plus create, delete, merge and split) appends a revision row recording who, when, and the previous values. An `update` within 60 s of the same user's previous `update` on the same segment adds no new row, so autosave bursts collapse (confirmed 2026-11-08).

### D-027 — Test databases

- Date: 2026-11-08 · Status: decided
- Decision: tests use the docker compose Postgres; each test file creates its own throwaway database, migrates it and drops it afterwards (`useTestApp()` in `apps/api/test/helpers/testApp.ts`). CI runs Postgres as a service.

### D-026 — Postgres driver

- Date: 2026-11-08 · Status: decided
- Decision: node-postgres (`pg`) with Drizzle's `node-postgres` adapter.

### D-025 — Task lifecycle: submit = done

- Date: 2026-11-08 · Status: decided
- Decision: `unassigned → assigned → in_progress → completed`. No review stage in v1. Proposed detail: an admin can reopen a completed task (back to `assigned`).

### D-024 — A task is one recording in the full BhashaCheck editor

- Date: 2026-11-08 · Status: decided
- Decision: each task is one audio file annotated exactly as in Lite: segments with times, speakers, verified/flag/note, merge/split, VAD seeding, `.rsml`/`.srt` import and export, insights.

### D-023 — Roles are fixed account types; the super admin runs the system

- Date: 2026-11-08 · Status: decided · Refines D-020
- Decision:
  - Every account has one global type: `super_admin`, `admin` or `annotator`.
  - The **super admin** approves sign-ups, creates projects and assigns admins to them.
  - **Admins** manage the projects they're assigned to: upload audio as tasks, add annotators, assign tasks.
  - **Annotators** work on their assigned tasks.
- Proposed detail: the super admin chooses the account type when approving a sign-up.

### D-022 — Audio in S3-compatible object storage

- Date: 2026-11-07 · Status: decided · Supersedes D-004
- Decision: audio lives in S3-compatible storage behind one storage module; the database stores keys and metadata. Provider and upload path: D-035.

### D-021 — Sign-up with admin approval

- Date: 2026-11-07 · Status: decided · Resolves D-018
- Decision: anyone can sign up; the account stays `pending` until the super admin approves it. `pending`, `rejected` and `deactivated` accounts are blocked on every request, not just at login.

### D-020 — Roles: super admin, project admins, annotators

- Date: 2026-11-07 · Status: decided · Refined by D-023

### D-019 — PostgreSQL instead of SQLite

- Date: 2026-11-07 · Status: decided · Supersedes the database part of D-003
- Context: a project-level decision, made together with the reference spreadsheet `../RSML_Annotation_Platform_System_Design.xlsx`.

### D-018 — Who may register?

- Status: resolved by D-021

### D-009 — Collaboration model with Claude

- Date: 2026-11-04 · Status: decided
- Decision: pair programming; the owner owns all design decisions; Claude proposes options and logs decisions here. Rules are in `CLAUDE.md`.

### D-008 — Repository location

- Date: 2026-11-04 · Status: decided
- Decision: a pnpm monorepo in `BashaCheck/bhashacheck/`; Lite and the presentation docs stay alongside it, outside the repo.

### D-007 — Speaker deletion

- Date: 2026-10-22 · Status: decided
- Decision: allowed except speaker 1; referencing segments become unassigned in the same transaction.

### D-006 — VAD runs on the server, in-process

- Date: 2026-10-22 · Status: decided
- Decision: ffmpeg decode + Silero via `onnxruntime-node`, as a background task inside the API process, one job at a time; job status lives in the database.

### D-005 — `rsml/core` in the rsml library

- Date: 2026-10-22 · Status: decided
- Decision: a DOM-free `rsml/core` export (Vocabulary, findIssues, walkTags, defaults, VERSION) shared by browser and server.

### D-004 — Audio on local disk

- Date: 2026-10-22 · Status: superseded by D-022

### D-003 — SQLite + Drizzle

- Date: 2026-10-22 · Status: database superseded by D-019; Drizzle stands

### D-002 — Accounts with cookie sessions

- Date: 2026-10-22 · Status: session mechanism superseded by D-029; accounts and per-user UI preferences stand

### D-001 — Stack and scope

- Date: 2026-10-22 · Status: decided
- Decision: Node + Express + TypeScript backend; Next.js/React frontend; full Lite parity plus fixes; no scaling machinery in v1.
