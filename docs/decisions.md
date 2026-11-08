# Decisions log

Every decision that shapes the system is recorded here, newest first within each group. Claude proposes options; the owner decides; the decision is logged in the same change.

**Status values:** `decided` (by the owner) · `proposed` (Claude's default; owner to confirm or overturn) · `open` (needs a decision) · `superseded`.

Format for new entries:

```md
### D-NNN — Title

- Date: YYYY-MM-DD · Status: decided | proposed | open | superseded by D-NNN
- Context: why this needed deciding
- Options: what was considered
- Decision: what we chose
- Consequences: what follows from it
```

---

## Open

### D-037 — Can admins and the super admin edit tasks themselves?

- Status: open · Proposed default: admins can open and edit any task in projects they administer; the super admin can open and edit any task. Every edit is recorded in revisions (D-028) either way.

### D-035 — Storage provider and upload path

- Status: open
- Options (provider): Cloudflare R2 · Backblaze B2 · AWS S3. Options (upload): browser uploads straight to storage with a presigned URL, then confirms to the API · browser uploads to the API, which streams to storage.
- Proposed default: presigned direct upload. Large audio never passes through the API, and the API probes the file from storage on confirm.

### D-034 — Export scope

- Status: open · Proposed default: anyone who can open a task can export it as `.rsml`/`.srt`; admins can export a whole project (a zip of `.rsml` files).

### D-033 — What annotators can see

- Status: open · Proposed default: annotators see only the projects they belong to, and within them only the tasks assigned to them.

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
