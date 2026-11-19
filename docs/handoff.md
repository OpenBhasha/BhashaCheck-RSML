# Handoff — 2026-11-19 (slice 4 done: editor, stages, RSML files)

For the next Claude Code session. Read this, then `CLAUDE.md` (rules), `docs/design.md` (what to build) and `docs/decisions.md` (what's settled). This file is a snapshot: if it disagrees with those three or with the code, they win. Replace it at the end of your session.

Sessions start in the **workspace folder** `BashaCheck/` (one level above this repo). Its `CLAUDE.md` imports the repo's `CLAUDE.md` and this file. Paths here are relative to the repo `bhashacheck/`; run commands as `cd bhashacheck && …`.

---

## 1. Where things stand

**Repo:** `bhashacheck/` → `github.com/OpenBhasha/BhashaCheck-RSML`, branch `main`. Commits go straight to `main` (D-040); **push only when the owner asks**. Slice 4 is **not committed yet**: the owner decides when.

| Slice             | What works                                                                                                                                  | Key code                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Scaffold + schema | Express 5 API, Postgres via Drizzle; migrations `0000_initial_schema`, `0001_project_stages`                                                | `apps/api/src/db/schema/`, `drizzle/`                                                                  |
| 1: accounts       | Register/approve, JWT + rotating refresh cookie, user admin, profile, preferences                                                           | `modules/{auth,users,preferences}`, web `app/{login,register,pending}`, `(app)/{profile,admin/users}`  |
| 2: projects       | Projects with per-viewer counts and access, members with a project role (admin, annotator, reviewer), settings                              | `modules/{access,projects}`, web `(app)/projects/**`                                                   |
| 3: tasks          | Presigned upload → probe → task, rename, delete, signed audio                                                                               | `modules/tasks`, `lib/{storage,audioProbe}.ts`, web `projects/[projectId]/uploadPanel.tsx`             |
| 4: editor         | Speakers, segments, merge/split/verify-all, revisions; stages (transcription → verification), reviewers, send back; `.rsml` saved per stage | `modules/{speakers,segments,revisions,editor,workflow,transcripts}`, `packages/rsml-format`, web below |

The web editor lives in `apps/web/src/app/(app)/tasks/[taskId]/editor/`:

| File                                                                                               | Role                                                                                        |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `taskEditor.tsx`                                                                                   | Composition root: state (active segment, filter, loop, modal), wiring                       |
| `taskHeader.tsx`                                                                                   | Stage badges, people, Start / Submit for verification / Approve / Send back / Reopen        |
| `editorToolbar.tsx`, `segmentList.tsx`, `segmentRow.tsx`, `timeField.tsx`                          | Lite's toolbar, rows, gaps and time inputs                                                  |
| `segmentPanes.tsx` + `useRsmlEditor.ts`                                                            | rsml editor and preview per live row (public API; edits observed with a `MutationObserver`) |
| `waveformPlayer.ts` + `useWaveform.ts` + `waveformPanel.tsx`                                       | Instance-based port of Lite's `waveform.js` (WaveSurfer 8), controls, scrub strip           |
| `useAutosave.ts`                                                                                   | Per-field saves (D-055)                                                                     |
| `useEditorActions.ts`                                                                              | Add, delete, merge, split, verify all, speakers, transitions; each flushes autosave first   |
| `useRowActivation.ts`                                                                              | Live rows near the viewport (two IntersectionObservers, 600 px / 1,500 px, cap 24)          |
| `useSegmentNavigation.ts`, `useEditorShortcuts.ts`                                                 | Select, scroll, focus, Tab/Shift+Tab, jump to latest, follow playback; Lite's shortcuts     |
| `speakerModal.tsx`, `flagModal.tsx`, `shortcutsModal.tsx`, `speakersDrawer.tsx`, `editorModal.tsx` | Lite's modals and the settings drawer (speakers)                                            |
| `taskCache.ts`, `playhead.ts`, `labels.ts`, `time.ts`                                              | Cache updaters, playhead store, labels, time formatting                                     |

**Health (2026-11-19):**

- `pnpm check` is green: format, lint (incl. React Compiler rules), typecheck, **117 API tests** (stages, reviewers, send back, RSML files incl. the undo-on-storage-failure path, member roles, a byte-for-byte comparison with Lite's RSML writer).
- `pnpm --filter @bhashacheck/web build` succeeds. The build output confirms rsml's UMD file is bundled as a browser script, so its default export works unmodified.
- `0001_project_stages` applied cleanly to the local dev database.
- **The editor has never run in a real browser.** Nothing here proves the waveform, rsml editors, autosave, shortcuts or modals behave. That's the first job (§2).

---

## 2. Next

### 2a. First: click through the editor in a browser

Run the setup in §6, then as an annotator and a reviewer, check against Lite (`../BhashaCheck-Lite/web/`):

- the waveform loads; drag on empty space creates a segment; dragging region edges saves times; region labels and colours (verified, flagged); zoom, speed, loop, split at playhead, scrub strip and wheel panning;
- rows: rsml editors mount near the viewport and turn to plain text far away; typing autosaves ("Saving..." → "All changes saved"); time inputs, speaker select with "+ Add new speaker", flag modal, play/delete, add and merge gaps;
- toolbar: verify all, flagged filter, font size, jump to latest, settings drawer (speaker roster: edit, remove, fill unassigned);
- shortcuts (Ctrl+/ lists them); submit → the task moves to verification and the annotator's editor turns read-only; the reviewer edits, sends back or approves; `.rsml` files appear under `projects/<p>/transcripts/<task>/` in the bucket.

Fix what breaks, keeping to rsml's and WaveSurfer's public APIs (D-054). Then consider Playwright smoke tests (owner to confirm; recommended).

### 2b. Then: slice 5

Step 0 `rsml/core` in the rsml repo (`Vocabulary`, `findIssues`, `walkTags`, defaults, `VERSION`, plus the editor hooks D-054 is waiting for: render mode and hide-disfluencies options, a change callback, a completion hook). Then:

- `packages/rsml-format` gains the parser (`parseTranscript`: port `parseSRT` + `textToConfig`), with Lite fixtures;
- task import (setup screen with an import dropzone, `replaceExisting`);
- project tag sets (settings drawer) — the `.rsml` config block then lists effective tag sets (D-057);
- the insights modal and the RSML error/warning counters;
- restore Lite's global display switches and completion extras once rsml has the hooks.

Slice 6 (auto-segmentation) is unchanged: see `docs/design.md` §6 "VAD".

---

## 3. Waiting on the owner

- **Open:** D-034 (project export: still wanted now that files go to S3?), D-031 (spreadsheet CSV corpus), D-017 (version number), D-016 (where the PDF and explainer docs live).
- **Proposed, to confirm or overturn:** D-010 to D-013, D-015, D-030, D-041, D-042, D-049, D-051 (RustFS), D-052 (403 for visible-but-forbidden), D-053 (slice 4 API details) and the details of **D-056** (stage flow, member roles, send back, migration backfill) and **D-057** (file layout, undo on storage failure, tag sets written).
- **Infrastructure:** the rsml repo (Step 0); a production S3 bucket and IAM key (`docs/deploy.md` §1b); domains; the Dokploy setup.

---

## 4. Gotchas

- **Docker is the owner's.** If Postgres or S3 is unreachable (`ECONNREFUSED :5432` / `:9000`) and Docker Desktop is down, ask them to start it; never launch it yourself. If Docker is running but the containers aren't, `pnpm db:up` starts them.
- **Effect events for imperative widgets.** WaveSurfer and rsml listeners outlive renders. Wrap callbacks with `useEffectEvent` and call them from inside the effect (see `useWaveform.ts`), instead of adding deps or disabling `exhaustive-deps` (inline disables are banned).
- **Never let React render children into an element rsml mutates.** `segmentPanes.tsx` swaps keyed elements between the live editor and the plain text for that reason.
- **The editor's task query never refetches on its own** (`useTask`: `staleTime: Infinity`, no focus/reconnect refetch); a refetch would overwrite unsaved text. Transitions flush autosave first, then refetch.
- **rsml has no exported defaults.** The speaker modal's language list fills from the first live annotator's `opts.languages`, so it's empty until a segment has been opened (D-054).
- **MinIO is gone**; use the RustFS container. It doesn't enforce the signed Content-Type on PUTs (real S3 does). Browser uploads need the bucket's CORS rule (`pnpm storage:setup`).
- **TypeScript is pinned to 6.0.x** (typescript-eslint doesn't support 7 yet).
- **Drizzle can't do column-list `ON DELETE SET NULL`.** Clear columns in the service, in the transaction (D-041).
- **`pnpm db:generate --name=<what>`:** pass args without `--`. Read the SQL; a new migration may be hand-edited before it's applied (as `0001` was, for its backfill); never edit an applied one.
- **Pipes inside markdown table cells** must be escaped as `\|`.

---

## 5. Local setup

```bash
cd bhashacheck
pnpm install
cp apps/api/.env.example apps/api/.env     # dev JWT secrets, dev super admin, local S3
pnpm db:up                                 # Postgres :5432 + RustFS :9000 (Docker must be running)
pnpm storage:setup                         # creates bhashacheck-dev + CORS for http://localhost:3000
pnpm check                                 # green before you change anything
pnpm dev                                   # API :4000
pnpm dev:web                               # web :3000
```

## 6. Click-through

1. Sign in as `admin@example.com` / `change-this-password`.
2. Create a project.
3. Register two accounts in private windows and approve both as annotators under _Users_.
4. Under _Members_, add one as an **Annotator** and the other as a **Reviewer**.
5. Upload a WAV/MP3 under _Tasks_; pick its annotator and reviewer.
6. As the annotator: open the task, annotate, **Submit for verification**.
7. As the reviewer: open it, edit, **Send back** or **Approve**.
8. As the admin: **Reopen**; check the `.rsml` files in the bucket.
