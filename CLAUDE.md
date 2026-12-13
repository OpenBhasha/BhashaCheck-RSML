# BhashaCheck — rules for Claude

BhashaCheck is an RSML speech-annotation platform:

- A **super admin** approves sign-ups, creates **projects** and assigns **admins**.
- Admins upload recordings as **tasks** and assign them to **annotators**.
- Annotators annotate each task in the BhashaCheck editor (segments, speakers, RSML text, VAD, import/export) and submit it.

This repo is the full-stack rebuild of BhashaCheck Lite (a browser-only, single-user app). It must stay **simple, fast and infra-light**: one API process, PostgreSQL, S3-compatible storage for audio.

Sessions usually start one level up, in the `BashaCheck/` workspace, whose `CLAUDE.md` imports this file. Paths here are relative to this repo (`bhashacheck/`).

Read before doing anything non-trivial:

- `docs/handoff.md`: where the last session stopped and what comes next. **Start here.**
- `docs/design.md`: the design (roles, data model, API contracts, flows). **Source of truth.**
- `docs/decisions.md`: decisions the owner has made (binding), proposed defaults, and open questions. Never treat a `proposed` or `open` item as settled. Ask.
- `../RSML_Annotation_Platform_System_Design.xlsx`: reference design supplied to the project (MERN-based). Informative, not binding.
- `../docs/BhashaCheck-Explained.md`: plain-language explainer and glossary (describes the earlier single-user v1).
- `../BhashaCheck-Lite/web/js/`: the original app. Read-only reference for behaviour parity. Never edit it.

---

## 1. How we work together (most important)

The owner writes a lot of this code themselves and **owns every decision**. Claude is a pair programmer, not the architect.

1. **Never decide design on your own.** Anything that shapes the system needs the owner's choice first. That includes:
   - a new dependency, or a version change;
   - a schema or migration change;
   - an API contract change (paths, request/response shapes, status codes);
   - folder structure or layering;
   - error semantics, security behaviour, and any deviation from `docs/design.md`.

   Present 2–3 options with trade-offs and a recommendation, then **wait**.

2. **Small, obvious implementation choices are fine** (a variable name, a helper inside one file). Mention them in your summary so the owner can veto.
3. **When the owner decides, log it.** Add an entry to `docs/decisions.md` in the same change.
4. **Respect the owner's code.** When they ask for a review, review it: point out problems with reasons and suggest changes. Don't rewrite it wholesale. Keep their style unless it breaks a rule here.
5. **Explain, don't just do.** When you implement something, say briefly what you did and why, so the owner can maintain it. If you're unsure of intent, ask one focused question instead of guessing.
6. **Stay in scope.** Do what was asked. Note other problems you see; don't fix them unasked.
7. **Never commit, push, or delete files** unless asked.

---

## 2. Status

- Done: monorepo scaffold on PostgreSQL (tooling, bootstrap, config, logging, errors, migrations at boot, `/health`, `/meta`, per-file test databases). Increment 1: the full schema (`src/db/schema/`, `drizzle/0000_initial_schema.sql`) with constraint tests.
- Done, increment 2: auth and accounts:
  - `auth/` module: JWT access + rotating refresh tokens, register/login/refresh/logout/me;
  - `users/` module: approval and user admin, profile and password;
  - `preferences/` module;
  - `http/middleware/auth.ts`;
  - super admin seed at boot.
- Done, slice 1 (web + deploy):
  - `apps/web` Next.js app: sign in, sign up, awaiting approval, profile, user admin, projects placeholder;
  - Dockerfiles for both apps;
  - `docs/deploy.md` (Dokploy, two subdomains, watch paths).
- Done, slices 2 + 3: projects, members, storage, tasks:
  - API: `modules/{access,projects,tasks}`, `lib/storage.ts` (S3), `lib/audioProbe.ts` (music-metadata), `http/middleware/scope.ts` (`loadProject`, `loadTask`, `requireManage`);
  - web: projects list, project page (tasks + upload, members, settings), task page with audio player;
  - local S3 = RustFS in docker compose; `pnpm storage:setup` creates the bucket and its CORS rule.
- Done, slice 4: the task editor, project stages and RSML files:
  - API: `modules/{speakers,segments,revisions,editor}`; `GET /tasks/:taskId` is the editor aggregate (with `canEdit`). Every editor write goes through `tasks.edit(scope, user, work)`, which locks the task row, refuses completed tasks (409), allows only the current stage's worker or admins (403) and auto-starts the worker's task;
  - stages (D-056): `transcription` → `verification`; project members are `admin` | `annotator` | `reviewer`; transitions live in `modules/workflow` (assign, assign-reviewer, start, submit, send-back, reopen);
  - RSML files (D-057): each stage's submit writes `projects/<p>/transcripts/<task>/<stage>.rsml` via `modules/transcripts` and `packages/rsml-format` (byte-identical to Lite's writer);
  - web: `app/(app)/tasks/[taskId]/editor/` is the ported Lite editor (wavesurfer.js 8.1.0, rsml 3.4.0, public APIs only, D-054); per-field autosave (D-055); members page and task table handle reviewers and stages.
- Done, slice 5 part 1, tagging (D-058): rsml 3.5.0 with `rsml/core` in the rsml repo (`../rsml`, unpublished); `modules/tagSets` (list, add, remove, reset, usage); `components/tagSetsPanel.tsx` on the project Settings page and in the editor's settings drawer; the editor uses rsml's new public options (global display switches, code-mix boost, accents, status line, `onChange`). Since D-076 the web app installs rsml 3.5.1 from npm and the tag-set rules live in `packages/rsml-format`.
- Done, rest of slice 5 (D-059, D-068, D-069, D-070): transcript import, RSML download, insights, speaker colours, math preview.
- Next: RSML issue counters (waiting for rsml) and slice 6 (VAD). Start from `docs/handoff.md`.
- Scoped routes: project routes run `loadProject`, task routes run `loadTask`. Read them with `projectScope(req)` / `taskScope(req)` (`{project|task, access}`); guard admin actions with `requireManage`. New routes under `/projects/:projectId` or `/tasks/:taskId` go into the matching `nested` list in `app.ts`.
- Build order: vertical slices (D-047). Each slice ships a backend increment together with its UI.
- Wiring: services are created once in `src/services.ts` (`createServices`). `createApp` receives them, and so do `server.ts` and tests. New modules add their service there.
- Protected routes: `router.use(authenticate, requireApproved, requireRole(...))`; read the caller with `authUser(req)`.
- Docker is started by the owner (it needs admin rights). If Postgres is unreachable, ask them; never launch Docker Desktop yourself.
- Git: commit increments straight to `main` (D-040). Push only when asked.
- Test helpers:
  - `useTestApp()`: app + throwaway DB + throwaway S3 bucket;
  - `editor.ts`: `assignedTask(ctx)` (a team plus a task assigned to its annotator and reviewer) and `editorClient(ctx, auth, taskId)` for the editor endpoints;
  - `factories.ts`: `insertUser`, `insertProject`, `insertMember({projectId, userId, role, addedBy})`, `insertTask`;
  - `scenario.ts`: `projectWithTeam()` gives a project with a signed-in super admin, admin, annotator and reviewer, each with `.auth`;
  - `uploads.ts`: `makeWav(ms)`, `uploadTask()`, the real presign → PUT → confirm flow;
  - `assertions.ts`: `expectViolation(query, constraintName)`.
- rsml library: `../rsml` (github.com/OpenBhasha/RSML). Source in `npm-package/src/`, `npm test` builds and tests; the owner publishes.

Update this section when a phase completes.

---

## 3. Commands

Run from the repo root.

| Command                             | What it does                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm install`                      | Install everything                                                                |
| `pnpm db:up` / `pnpm db:down`       | Start / stop local Postgres + S3 (RustFS on :9000). Needed for `dev` and `test`.  |
| `pnpm storage:setup`                | Create the S3 bucket from `.env` and apply its CORS rule (once per environment)   |
| `pnpm dev`                          | API with watch mode on `PORT` (default 4000)                                      |
| `pnpm dev:web`                      | Next.js web app on port 3000 (talks to the API at `API_PUBLIC_URL`)               |
| `pnpm docker:api` / `docker:web`    | Build the production images locally (same Dockerfiles Dokploy uses)               |
| `pnpm test`                         | All tests (Vitest)                                                                |
| `pnpm typecheck`                    | `tsc --noEmit` in every package                                                   |
| `pnpm lint` / `pnpm lint:fix`       | ESLint (type-aware)                                                               |
| `pnpm format` / `pnpm format:check` | Prettier                                                                          |
| `pnpm check`                        | format check + lint + typecheck + test. **Must pass before you say you're done.** |
| `pnpm db:generate --name=<what>`    | Create a migration from schema changes (`apps/api/drizzle/`); review the SQL      |
| `pnpm build` / `pnpm start`         | Production bundle (`apps/api/dist/server.js`) and run it                          |

Environment: copy `apps/api/.env.example` to `apps/api/.env` (`DATABASE_URL` is required). Tests connect to the compose Postgres, or to `TEST_DATABASE_URL` if set.

---

## 4. Repository layout

```
apps/web/                 Next.js 16 web app (App Router), deployed separately
  src/app/                routes; (app)/ = signed-in area guarded by (app)/layout.tsx
  src/lib/api/            client.ts (fetch + token refresh), endpoints.ts (typed API calls), context.tsx
  src/lib/session.tsx     session as a TanStack query; useSession()
  src/components/         shared UI (header, forms, toasts, navigation)
  src/styles/app.css      Lite's design tokens and components, ported
apps/api/                 Express API, deployed separately
  src/server.ts           process entry: config → logger → Pool + migrations → listen → shutdown
  src/app.ts              createApp(deps): middleware chain + routers. No side effects.
  src/config/env.ts       zod-validated env → typed Config (camelCase)
  src/db/client.ts        openDatabase (pg Pool + Drizzle), migrateDatabase
  src/db/schema/          Drizzle tables, one file per table group, re-exported from index.ts
  src/http/middleware/    cross-cutting middleware (auth, project loading, errors, 404)
  src/lib/                errors.ts (AppError family), logger.ts
  src/modules/<feature>/  one folder per feature (see §5)
  drizzle/                generated migrations. Never edit an applied migration.
  test/                   Vitest + supertest; helpers/ for shared setup
packages/contracts/       zod schemas + inferred types shared by API and web. No runtime deps besides zod.
packages/rsml-format/     pure RSML/SRT codec. No I/O, no DB, no Express.
docs/                     design.md, decisions.md, deploy.md
docker-compose.yml        local Postgres for dev and tests
```

**Web app rules**

- Every call to the API goes through `endpoints.ts` with a contracts schema for the response. Never call `fetch` directly from a component.
- Server data lives in TanStack Query (query keys start with the resource name, e.g. `["users", filter]`); mutations invalidate the keys they change.
- Forms use react-hook-form with `zodResolver(<contracts schema>)`; show server errors with `errorMessage(error)` or map them to a field.
- Pages under `(app)/` are client components; the layout already guarantees an approved, signed-in user.
- Port UI from `../BhashaCheck-Lite/web/` faithfully (D-046): reuse its markup structure, class names and CSS in `app.css`, swapping jQuery and DOM code for React.
- No `useEffect` that sets state on mount; use queries, event handlers or derived values (the React Compiler lint rules enforce this).

Workspace packages export TypeScript source (`"exports": "./src/index.ts"`). There is no package build step: `tsx` runs them in dev and `tsup` bundles them into the API.

---

## 5. Architecture rules

**Layering** inside a feature module. Dependencies only point downward:

```
<feature>.routes.ts      Router factory: paths + middleware. No logic.
<feature>.controller.ts  Parse input with contracts schemas → call service → send DTO. No SQL, no business rules.
<feature>.service.ts     Business rules and transactions. Throws AppError subclasses. No req/res.
<feature>.repository.ts  Drizzle queries only. No rules, no HTTP.
```

- Modules talk to each other **through services only**, never another module's repository.
- Dependencies are passed in explicitly (factory functions taking `db`, `config`, other services). No module-level singletons, no importing `server.ts`.
- `app.ts` must stay side-effect free so tests can build an app against a temp database.
- Files are `camelCase.ts`; module files are prefixed with the module name (`segments.service.ts`).
- Router factories are named `<feature>Routes(deps)`.

---

## 6. Code rules

**TypeScript**

- `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly` are on.
- No `enum`, `namespace` or constructor parameter properties. Use `as const` arrays + zod enums, and explicit fields.
- No `any`. Use `unknown` and narrow it. No non-null `!` unless the invariant is obvious on the same screen.
- `import type` for type-only imports (lint enforces it). Imports are extensionless.
- Named exports only, except where a tool requires default (`*.config.ts`).
- Explicit return types on exported functions.
- Derive types from zod schemas (`z.infer`). Don't hand-write a type that duplicates a schema.

**Style**

- **No explanatory comments.** Names and small functions carry the meaning. Only if a non-obvious external constraint forces odd code may you add one short line saying _why_.
- Small functions, early returns, no deep nesting. One responsibility per file.
- No dead code, no commented-out code, no speculative abstractions or "future" options.
- Prettier formats everything; don't hand-format against it.

**Errors**

- Throw `AppError` subclasses from `src/lib/errors.ts`; never `res.status(...)` for errors in controllers.
- Codes come from `ERROR_CODES` in contracts. Adding a code is a contract change (§1).
- Request validation: controllers call `schema.parse(req.body)` / `.parse(req.params)` / `.parse(req.query)`. A `ZodError` becomes 400 `VALIDATION` in `errorHandler`.
- Domain rule broken by well-formed input → `RuleViolationError` (422). State conflict → `ConflictError` (409). Missing **or not visible to the caller** → `NotFoundError` (404, never 403). Only an account-status block (pending/rejected/deactivated) is 403.
- Never leak internals (stack traces, SQL) in responses. Log them.

**Logging**

- Use `req.log` in request scope, the injected `logger` elsewhere. `console.*` is a lint error.
- Log objects first: `logger.info({ projectId }, "message")`. Never log passwords, tokens, cookies or audio contents.

---

## 7. Database rules (PostgreSQL + Drizzle `pg-core`)

- One `pg` Pool per process, created in `server.ts` and passed down as `db`. No module creates its own connection.
- Schema changes: edit `src/db/schema/` → `pnpm db:generate` → review the SQL → commit both. **Never edit an already-applied migration**; add a new one.
- Types:
  - ids are `uuid` with `defaultRandom()`, except per-task speaker ids (`integer`);
  - timestamps are `timestamp({ withTimezone: true })`; **times inside audio are integer milliseconds**;
  - enums are `pgEnum`; flexible maps are `jsonb().$type<T>()`; large byte counts are `bigint`.
- Constraints belong in the database (FKs, CHECKs, unique and partial indexes), not only in services.
- Transactions: `db.transaction(async (tx) => …)`. Pass `tx` to repositories. **No storage, network or ffmpeg calls inside a transaction.** Do them before or after, so locks are held briefly.
- Multi-row changes (merge, split, import, VAD results, speaker delete, assignment changes) are one transaction. A segment write and its revision row are always in the same transaction.
- Every query used by a list or lookup must hit an index. Use `explain` when unsure.
- Column names in SQL are `snake_case` (Drizzle `casing` or explicit names); TypeScript properties are `camelCase`.

---

## 8. API rules

- Base path `/api/v1`. JSON in and out, camelCase fields. Uploads are multipart.
- Follow `docs/design.md` §5 exactly. Shapes live in `packages/contracts` and are used by both API and web.
- Error body is always `{ "error": { "code", "message", "details"? } }`.
- Every non-public route goes through `requireAuth` (JWT + current status/role from the DB). Project routes add `loadProject`, task routes add `loadTask`; these enforce the permission table in `docs/design.md` §2.
- PATCH is partial; only send changed fields. Structural operations (merge, split, verify-all, import) are single endpoints applied atomically.
- Status codes: 200 read/update, 201 create, 202 accepted job, 204 delete/logout, then the error codes in the design.

---

## 9. Testing rules

- Vitest + supertest. Every endpoint gets integration tests through `useTestApp()`: each test file gets its own throwaway Postgres database with migrations applied. `pnpm db:up` must be running.
- Test names describe behaviour: `"returns 404 for a task assigned to someone else"`.
- Cover every row of the permission table, the status gate, task lifecycle transitions, and the rules that fix Lite's bugs (speaker ids never reused, speaker delete unassigns, ms precision, `replaceExisting`).
- `packages/rsml-format` gets unit tests with real Lite fixtures; round-trips must be byte-identical.
- No mocking the database; use the real temp database.
- `pnpm check` must pass before a task is called done. If something fails, report it honestly with the output.

---

## 10. Security rules

- Passwords: bcrypt via `src/lib/passwords.ts` only (D-036); max 72 bytes; never log or return hashes (repositories select `publicColumns`, without `password_hash`).
- Tokens (D-029):
  - access JWTs are short-lived and sent as `Authorization: Bearer`; the web app keeps them in memory, never in localStorage;
  - refresh tokens live only in an httpOnly cookie scoped to `/api/v1/auth`; store only their hash; rotate on use; revoke the family on reuse;
  - `requireAuth` re-reads status and role from the DB on every request.
- Never log tokens, cookies, passwords or signed storage URLs.
- Validate every input with zod; enforce size limits; verify uploads with ffprobe, not by extension.
- Storage paths are server-generated; never build a path from user input.
- Child processes (ffmpeg/ffprobe) via `execFile` with argument arrays, never a shell string.

---

## 11. Never

- Edit `../BhashaCheck-Lite/` or anything outside this repo without being asked.
- Add a dependency, change a contract, or change the schema without the owner's decision.
- Use workarounds: hidden DOM annotators, private library APIs, monkey-patching (the one approved exception is the autocomplete override, D-086), `@ts-ignore`, disabling lint rules inline.
- Weaken a test to make it pass, or claim checks passed without running them.
- Introduce scaling machinery (queues, Redis, caches, extra services). v1 is one API process + PostgreSQL + S3-compatible storage.
