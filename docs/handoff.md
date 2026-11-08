# Handoff — 2026-11-09 (after slices 2 + 3)

For the next Claude Code session. Read this, then `CLAUDE.md` (rules), `docs/design.md` (what to build) and `docs/decisions.md` (what's settled). This file is a snapshot: if it disagrees with those three or with the code, they win. Replace it at the end of your session.

Sessions start in the **workspace folder** `BashaCheck/` (one level above this repo). Its `CLAUDE.md` imports the repo's `CLAUDE.md` and this file. Paths here are relative to the repo `bhashacheck/`; run commands as `cd bhashacheck && …`.

---

## 1. Where things stand

**Repo:** `bhashacheck/` → `github.com/OpenBhasha/BhashaCheck-RSML`, branch `main`. Commits go straight to `main` (D-040); **push only when the owner asks** (`git status -sb` shows what's unpushed).

| Slice             | What works                                                                                                                                   | Key code                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Scaffold + schema | Express 5 API, Postgres via Drizzle, every table the app needs (incl. speakers, segments, revisions, VAD jobs, still unused)                 | `apps/api/src/db/schema/`, `drizzle/`                                                                                       |
| 1: accounts       | Register/approve, JWT + rotating refresh cookie, user admin, profile, preferences                                                            | `modules/{auth,users,preferences}`, web `app/{login,register,pending}`, `(app)/{profile,admin/users}`                       |
| 2: projects       | Projects with per-viewer task counts, members (admins and annotators), settings                                                              | `modules/{access,projects}`, web `(app)/projects/**`                                                                        |
| 3: tasks          | Upload (presigned PUT straight to S3 → probe with music-metadata → task), assign, start/submit/reopen, rename, delete, signed audio playback | `modules/tasks`, `lib/{storage,audioProbe}.ts`, web `projects/[projectId]/uploadPanel.tsx`, `(app)/tasks/[taskId]/page.tsx` |
| Deploy            | Dockerfiles for both apps, Dokploy guide incl. AWS S3 setup                                                                                  | `apps/*/Dockerfile`, `docs/deploy.md`                                                                                       |

**Health:**

- `pnpm check` is green with **77 API tests**, including a real presign → PUT → probe → range-GET round trip against local S3.
- The full browser flow was replayed over HTTP with the web `Origin` header: S3 CORS preflight, upload, playback, the annotator/admin lifecycle, and the project delete removing audio. All pass.
- The web UI has **still not been clicked through in a real browser**. Do that early (see §6).

**Local S3:** RustFS (`rustfs/rustfs:1.0.4`) runs from `docker-compose.yml` on `:9000`, because MinIO images can no longer be pulled (D-051). `pnpm storage:setup` creates `S3_BUCKET` and its CORS rule for `WEB_ORIGIN`. Tests make a throwaway bucket per file.

---

## 2. Next: slice 4, the task editor

Goal: an annotator opens `/tasks/[taskId]` and gets **Lite's editor**, working against the API instead of IndexedDB. That page currently shows an audio player and a placeholder panel; the editor replaces the placeholder. The database tables already exist (`speakers`, `segments`, `segment_revisions`); slice 4 adds their API and the UI.

### 2a. Ask the owner first

- **D-037:** can project admins and the super admin edit segments, or only the assignee? (Proposed default: admins can, and every edit is recorded in revisions.)
- **Proposed in design §5, confirm:** the first segment edit on an `assigned` task moves it to `in_progress`; a `completed` task is read-only until reopened.
- **Autosave:** the plan is per-field PATCH, text debounced ~500 ms; times, speaker and flags sent immediately. Confirm.
- **Browser tests:** add Playwright for the editor now, or later?
- **WaveSurfer:** Lite loads `wavesurfer.js@7` (regions + timeline plugins) from a CDN. Use the npm package `wavesurfer.js@7`; that's a new dependency, so confirm.

### 2b. API work (design §5 "Inside a task", §4 rules)

New modules `speakers`, `segments`, `revisions`. All routes sit under `/tasks/:taskId` (mount them inside `taskRoutes`' scoped router, after `loadTask`). The contracts go in `packages/contracts/src/{speakers,segments}.ts`.

- **`GET /tasks/:taskId`** grows into the editor aggregate: `{ task, project: { id, name, access, defaultCodeMixLanguage, tagOverrides }, audio, speakers, segments }`.
  - Segments are ordered by `start_ms, id`.
  - Until Step 0, return the project's raw `tagOverrides` and let the browser's `RSMLAnnotator` merge them with its defaults (that's exactly what Lite does).
- **Speakers:**
  - `POST` takes the id from `tasks.next_speaker_id` and increments it in the same transaction;
  - `PATCH`;
  - `DELETE` sets `speaker_id = null` on the speaker's segments, then deletes it, in one transaction; speaker 1 is refused with 409 (D-007, D-041);
  - `POST /speakers/:id/fill-unassigned`.
- **Segments:**
  - `POST` creates a segment, `PATCH` changes any field partially, `DELETE` removes one;
  - `POST /segments/:id/merge-next` and `POST /segments/:id/split {atMs}`;
  - `POST /segments/verify-all {verified}`.
  - Rules, copied from Lite:
    - times are clamped to the audio length and a segment must last at least 20 ms;
    - a new segment defaults to speaker 1;
    - **merge:** texts are joined with a space; the speaker falls back to the next segment's; `verified` resets; `flagged` is OR'ed; notes are joined with `" / "`;
    - **split:** `start+20 < at < end-20`; the text stays on the first half, which becomes unverified; the new half keeps the speaker.
- **Revisions (D-028):**
  - every segment write inserts a revision row (with `previous`) in the **same** transaction;
  - an `update` within 60 s of the same user's previous `update` on that segment adds no row;
  - `GET /segments/:id/revisions` and `GET /tasks/:taskId/revisions?cursor=`.
- **Write guard:** reject writes when the task is `completed` (409 or 403, ask). Auto-start `assigned` → `in_progress` on the first write, if confirmed in 2a.
- **Tests:** follow `test/tasks/*.test.ts`. Use `projectWithTeam()` and `insertTask(..., { status: "assigned", assigneeId })`. Cover:
  - speaker ids are never reused (delete the highest, add a new one);
  - deleting a speaker unassigns its segments;
  - merge/split rules and the 20 ms boundaries;
  - verify-all;
  - the revision rows and the 60 s collapse;
  - the completed-task guard;
  - an annotator can't touch someone else's task (404).

### 2c. Web work: porting Lite's editor

The source is `../BhashaCheck-Lite/web/`:

- `js/editor.js`: 1,832 lines, the row list, toolbar, shortcuts, merge/split;
- `js/waveform.js`: 470 lines, WaveSurfer + regions + scrub strip;
- `js/speakers.js`: 291 lines, the speaker modal and roster;
- `js/math.js`: MathJax in previews;
- `css/app.css`: lines ~127–900 are the editor styles.

Port the markup and class names; move the CSS into `src/styles/app.css` without its comments.

Suggested component split (`apps/web/src/app/(app)/tasks/[taskId]/editor/`):

| Lite piece                                       | React piece                                             | Notes                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mountEditor` / screen layout                    | `TaskEditor.tsx`                                        | Loads the aggregate with `useTask`; owns the active segment id and the playhead                                                                                                                                                                                                                                                                                                          |
| `waveform.js`                                    | `Waveform.tsx` + `useWaveSurfer`                        | npm `wavesurfer.js@7` + regions + timeline. Audio URL from the aggregate (signed URL, expires after `AUDIO_URL_TTL_SECONDS`: refetch the task when playback errors). Drag on empty space creates a segment; dragging region edges updates times                                                                                                                                          |
| `buildRow` / `activate` / `deactivate` / `sweep` | `SegmentList.tsx` + `SegmentRow.tsx`                    | Keep Lite's performance model: a live `RSMLAnnotator` only for rows near the viewport (IntersectionObserver, cap ≈ 24, `MAX_ACTIVE` in Lite); other rows render plain text                                                                                                                                                                                                               |
| RSML editor + preview                            | `RsmlField.tsx`                                         | The npm `rsml` package touches `window` at import, so load it with dynamic `import()` inside an effect on the client only. Construct it with `{ textarea, output, ...tagOverrides }` like Lite. Lite's `patchCompletions` / `_cmComplete` / `_render` monkey-patches are **not allowed** (`CLAUDE.md` §11); drop those behaviours, or ask the owner to add hooks in `rsml/core` (Step 0) |
| Speaker dropdown + modal (`speakers.js`)         | `SpeakerSelect.tsx` (react-select) + `SpeakerModal.tsx` | "+ Add new speaker" opens the modal; the language list comes from the annotator's `opts.languages`                                                                                                                                                                                                                                                                                       |
| Flag/note modal                                  | `FlagModal.tsx`                                         |                                                                                                                                                                                                                                                                                                                                                                                          |
| Toolbar                                          | `EditorToolbar.tsx`                                     | Verify-all checkbox + count, flagged-only filter, render-mode switch (Normalized/Verbatim), hide-disfluencies switch, font size A-/A/A+, "jump to latest". **Zoom, speed, font size and the two switches persist through `/me/preferences`** (already built)                                                                                                                             |
| `handleShortcut`                                 | `useEditorShortcuts.ts`                                 | Shift+Space play/pause · Ctrl+Shift+Space play the active segment · Ctrl+Shift+. / , speed up/down · Shift+Enter verify and go to next · Tab / Shift+Tab next/previous segment · Ctrl+/ shortcuts help · Esc closes modals                                                                                                                                                               |
| `scheduleSave` (whole state)                     | TanStack mutations per field                            | Text: debounce ~500 ms per segment. Use optimistic updates (`setQueryData`) so typing never waits; show Lite's "Saving… / All changes saved" indicator in the header                                                                                                                                                                                                                     |
| Merge / split / add / delete                     | Mutations returning the changed rows                    | Update the cached segment list from the response; no full refetch                                                                                                                                                                                                                                                                                                                        |
| Math (`math.js`)                                 | MathJax 4 via npm or a script tag                       | Typeset `.rsml-normalized` spans after each preview render. Without the `_render` monkey-patch, observe the output element with a `MutationObserver`                                                                                                                                                                                                                                     |

**Deferred to slice 5 (they need Step 0 `rsml/core`):**

- the RSML error/warning counters (Lite used the private `_findIssues`);
- insights;
- tag-set editing;
- export;
- import.

---

## 3. After the editor

| Slice | Content                                                                                                                                                                                                                                                                                                                                                                    | Blocked on                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 5     | Step 0 `rsml/core` (in the rsml repo: `Vocabulary`, `findIssues`, `walkTags`, defaults, `VERSION`). Then `packages/rsml-format` (port `srt.js` + `configText.js`, byte-for-byte round-trips with Lite fixtures), task import/export (setup screen with an import dropzone), project tag sets (settings drawer), insights modal, issue counters, project zip export (D-034) | **The rsml repo** (ask for its path or URL) |
| 6     | Auto-segmentation: `segmentation_jobs` runner in-process; ffmpeg reads the signed audio URL and pipes 16 kHz PCM frames into Silero (`onnxruntime-node`, model bundled in `apps/api/assets`), porting vad-web's `NonRealTimeVAD` with `redemptionMs: 200`. Add ffmpeg to the API Dockerfile. UI: "Auto-segment" on the setup screen, polling the job                       | ffmpeg locally (`winget install ffmpeg`)    |
| Later | CI (GitHub Actions: Postgres + RustFS services, `pnpm check`), an orphan-object sweep for uploads never confirmed, Playwright                                                                                                                                                                                                                                              |                                             |

---

## 4. Waiting on the owner

- **Open:**
  - D-037 (who edits tasks; blocks slice 4 rules);
  - D-034 (export scope);
  - D-031 (spreadsheet CSV corpus);
  - D-017 (version number);
  - D-016 (where the PDF and explainer docs live).
- **Proposed, to confirm or overturn:** D-010 to D-013, D-015, D-030, D-041, D-042, D-049, **D-051** (RustFS replaced the requested MinIO) and **D-052** (slice 2/3 behaviour, e.g. 403 for visible-but-forbidden actions).
- **Infrastructure:**
  - the rsml repo (Step 0);
  - a production S3 bucket and IAM key (`docs/deploy.md` §1b);
  - domains;
  - the Dokploy setup.

---

## 5. Gotchas

- **Docker is the owner's.** If Postgres or S3 is unreachable (`ECONNREFUSED :5432` / `:9000`), ask them to start Docker Desktop (it needs admin rights); never launch it yourself. Then `pnpm db:up` starts both containers.
- **MinIO is gone** (images can't be pulled). Use the RustFS container. It doesn't enforce the signed Content-Type on PUTs (real S3 does), which is fine because the API probes the audio.
- **Browser uploads need the bucket's CORS rule.** A new bucket with no rule makes the browser fail at "Uploading". Run `pnpm storage:setup`.
- **TypeScript is pinned to 6.0.x** (typescript-eslint doesn't support 7 yet).
- **Drizzle can't do column-list `ON DELETE SET NULL`.** Clear columns in the service, in the transaction (D-041).
- **React Compiler lint rules are on:** no `setState` in a mount effect; load data with TanStack Query. For imperative widgets (WaveSurfer, RSMLAnnotator, CodeMirror), create them in an effect that only touches refs and the widget, and push widget events back into React through callbacks.
- **The `rsml` npm package touches `window` at import** and loads CodeMirror from `esm.sh` at runtime. Use client-only dynamic import.
- **`AUDIO_URL_TTL_SECONDS` (1 h):** signed audio URLs expire. The editor must refetch the task (new URL) when the media element errors.
- **Pipes inside markdown table cells** must be escaped as `\|`.
- **`pnpm db:generate --name=<what>`:** pass args without `--`. Read the SQL; never edit an applied migration.
- **The smoke test left data:** dev runs left extra accounts in the local dev DB (`annotator-…@example.com`). That's harmless; `pnpm db:down && docker volume rm bhashacheck_pgdata bhashacheck_s3data` resets everything.

---

## 6. Local setup and a manual click-through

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

Click-through:

1. Sign in as `admin@example.com` / `change-this-password`.
2. Create a project.
3. Register an annotator in a private window, then approve them under _Users_.
4. Add them under _Members_.
5. Upload a WAV/MP3 under _Tasks_ and assign it.
6. As the annotator, open the task, play it, start it and submit it.
7. As the admin, reopen it.
