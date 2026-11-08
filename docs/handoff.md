# Handoff — 2026-11-09

For the next Claude Code session. Read this, then `CLAUDE.md` (rules), `docs/design.md` (what to build) and `docs/decisions.md` (what's settled). Treat this file as a snapshot: if it disagrees with those three or with the code, they win. Update or replace it at the end of your session.

Sessions start in the **workspace folder** `BashaCheck/` (one level above this repo). Its `CLAUDE.md` imports the repo's `CLAUDE.md` and this file. Paths in this file are relative to the repo `bhashacheck/`; run commands as `cd bhashacheck && …`.

---

## 1. Where things stand

**Repo:** `BashaCheck/bhashacheck/` (pnpm monorepo) → `github.com/OpenBhasha/BhashaCheck-RSML`, branch `main`. Commits go straight to `main` (D-040). **Push only when the owner asks.** Last commit `f06c7f3` may still be unpushed: run `git status -sb`.

| Done                                                                                                            | Where                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Scaffold: tooling, config, logging, errors, migrations at boot, `/health`, `/meta`                              | `apps/api/src/{server,app}.ts`, `config/`, `lib/`, `http/`   |
| Full PostgreSQL schema + constraint tests                                                                       | `apps/api/src/db/schema/`, `drizzle/0000_initial_schema.sql` |
| Auth & accounts: register/login/refresh/logout/me, approval, user admin, profile, preferences, super admin seed | `apps/api/src/modules/{auth,users,preferences}/`             |
| Web app slice 1: sign in/up, awaiting approval, profile, user admin, projects placeholder                       | `apps/web/src/`                                              |
| Docker images + Dokploy guide                                                                                   | `apps/{api,web}/Dockerfile`, `docs/deploy.md`                |

**Health:** `pnpm check` is green: 50 API tests; lint and typecheck cover the API, web and packages. Both Docker images were built and smoke-tested locally. The web UI has **not** been clicked through in a real browser yet.

**Not started:** projects/members, storage/tasks, the editor, import/export, tag sets, insights, VAD, CI, and Step 0 (`rsml/core`).

---

## 2. The plan from here (vertical slices, D-047)

Each slice = API increment + its web UI, tests, docs, one commit. Details per phase: `docs/design.md` §4–§8.

| Slice        | API                                                                                                                                                  | Web                                                                                  | Blocked on                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| **2 (next)** | Projects CRUD (super admin), project members (SA adds admins, admins add annotators), project settings (name, description, `defaultCodeMixLanguage`) | Projects list, project page, members panel                                           | D-033 (visibility) is answered by default in the design; confirm with owner     |
| 3            | S3 storage module, presigned upload, ffprobe, tasks CRUD, assign/start/submit/reopen                                                                 | Task upload, task list per project, assignment                                       | **D-035** (provider + upload path), bucket credentials, ffmpeg in the API image |
| 4            | Speakers, segments (CRUD, merge, split, verify-all), revisions                                                                                       | **Port of Lite's editor** (waveform, segment rows, RSML editor, shortcuts, autosave) | D-037 (who may edit)                                                            |
| 5            | `packages/rsml-format`, import/export, tag sets, insights                                                                                            | Setup screen (import), settings drawer, insights modal, export                       | **Step 0 `rsml/core`** (needs the rsml repo), D-034                             |
| 6            | Segmentation jobs: ffmpeg → Silero via onnxruntime-node                                                                                              | "Auto-segment" with progress                                                         | none beyond slice 3                                                             |

---

## 3. Before you write code: ask the owner

The owner makes every design decision (`CLAUDE.md` §1). Present options, recommend one, and wait. Currently pending:

- **Open:**
  - D-031: spreadsheet corpus/CSV features;
  - D-033: what annotators see;
  - D-034: export scope;
  - **D-035: storage provider and upload path** (blocks slice 3);
  - D-037: can admins edit tasks;
  - D-017: version number;
  - D-016: where the PDF and explainer docs live.
- **Proposed, awaiting confirmation:** D-010 to D-013, D-015, D-030, D-041, D-042, D-049. Don't build on them as if settled. If the owner confirms one, move it to _Decided_ in `docs/decisions.md`.
- **Step 0:** the `rsml` library repo is not in this workspace. Ask for it (local path or clone URL) before slice 5.

---

## 4. Gotchas learned the hard way

- **Docker is the owner's job.** If Postgres is unreachable (`ECONNREFUSED :5432`, or "failed to connect to the docker API"), ask the owner to start Docker Desktop (it needs admin rights). Never launch it yourself. Then run `pnpm db:up`.
- **TypeScript is pinned to 6.0.x** because `typescript-eslint` doesn't support TS 7 yet (D-013). Don't bump it.
- **`pnpm db:generate --name=<what>`**: pass args without `--`. Always read the generated SQL. Never edit an applied migration.
- **Drizzle can't do `ON DELETE SET NULL (column)`.** For composite foreign keys, keep `no action` and clear the column in the service, in the same transaction (D-041).
- **React Compiler lint rules are on.** No `setState` inside `useEffect` on mount; load data with TanStack Query. The session is itself a query (`src/lib/session.tsx`).
- **Pipes inside table cells in docs** must be escaped as `\|`, or the table breaks on GitHub.
- **`pnpm deploy` needs `--legacy`** in the API Dockerfile (pnpm 10). Both Dockerfiles copy every workspace `package.json` before `pnpm install --frozen-lockfile --filter …`.
- **The `rsml` npm package touches `window` at import** (its ESM entry sets `window.RSMLAnnotator`, and it loads CodeMirror from esm.sh at runtime). In Next.js, load it only in client components via dynamic `import()`, never during server rendering.
- **The web app reads `API_PUBLIC_URL` at runtime** in `app/layout.tsx` (which is `force-dynamic`). Don't switch to `NEXT_PUBLIC_*`, which would bake the URL in at build time.
- **Windows dev machine**, with Git Bash and PowerShell. `.gitattributes` forces LF; Prettier checks it.

---

## 5. Patterns to copy

- **New API module:**
  - copy the shape of `modules/users/`: `*.routes.ts` → `*.controller.ts` → `*.service.ts` → `*.repository.ts`;
  - wire the service in `src/services.ts` and mount the router in `src/app.ts`;
  - protect routes with `router.use(authenticate, requireApproved, requireRole(...))` and read the caller with `authUser(req)`.
- **New contract:** add schemas to `packages/contracts/src/<area>.ts`, then export them from `index.ts`. The API parses requests with them; the web app validates forms and responses with them.
- **New tests:** `useTestApp()` (a throwaway Postgres DB per file), `signedInAccount(ctx, { role })`, `bearer(token)`, `insertProject` / `insertTask`, `expectViolation(query, constraint)`.
- **New web page:**
  - put it in `apps/web/src/app/(app)/<route>/page.tsx` (client component);
  - add API calls to `src/lib/api/endpoints.ts`, then fetch with `useQuery` and change with `useMutation` + `invalidateQueries`;
  - use `Field` / `inputClass` / `FormAlert` from `components/forms.tsx`, and `useToast()`.
- **Porting Lite UI:** the source is `../BhashaCheck-Lite/web/` (`index.html`, `css/app.css`, `js/*.js`). Keep its markup and class names, move its CSS into `src/styles/app.css` (without comments), and replace jQuery and direct DOM code with React.

---

## 6. Local setup in one go

```bash
cd bhashacheck
pnpm install
cp apps/api/.env.example apps/api/.env   # contains dev JWT secrets and a dev super admin
pnpm db:up                               # owner must have Docker running
pnpm check                               # should be green before you change anything
pnpm dev                                 # API :4000
pnpm dev:web                             # web :3000 — sign in as admin@example.com / change-this-password
```
