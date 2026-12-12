# Handoff — 2026-11-23 (tagging built, not committed; next: import)

For the next Claude Code session. Read this, then `CLAUDE.md` (rules), `docs/design.md` (what to build) and `docs/decisions.md` (what's settled). This file is a snapshot: if it disagrees with those three or with the code, they win. Replace it at the end of your session.

Sessions start in the **workspace folder** `BashaCheck/`. Paths here are relative to the repo `bhashacheck/`; run commands as `cd bhashacheck && …`. The rsml library is cloned next to it at `../rsml` (github.com/OpenBhasha/RSML).

---

## 1. Where things stand

**Committed on `main`** (pushed up to `c2b587c`): slices 1–4 — accounts, projects and members (admin / annotator / reviewer), S3 upload, tasks, the ported Lite editor, two-stage workflow (transcription → verification, send back, approve, reopen), `.rsml` saved to S3 at each submit (D-053 to D-057).

**Built but NOT committed** (D-058, tagging):

- `../rsml/npm-package`: rsml **3.5.0** — source in `src/`, browser-free `src/core/` (`defaultVocabulary`, `vocabularyFrom`, `addEntry`, `removeEntry`, `findTagUses`, `countEntryUses`, `VERSION`), esbuild builds `rsml.js` (UMD), `rsml.cjs`, `rsml.esm.js`, `core.js`, `core.cjs`; types; 18 node:test tests (`npm test`). New editor options `renderMode`, `hideDisfluencies`, `toolbar`, `alwaysShowStatus`, `onChange`, `preferredLanguage`, `accents` + setters. **The owner reviews and publishes it**; not committed in that repo either.
- BhashaCheck: `apps/api/src/modules/tagSets` (`GET/POST/DELETE /projects/:id/tag-sets…`, `…/usage`), `apps/web/src/components/tagSetsPanel.tsx` (project Settings page + editor settings drawer `editor/settingsDrawer.tsx`), the editor now uses rsml 3.5.0's public options (`useRsmlEditor.ts`), `.rsml` files list full effective tag sets, `/meta` and file versions come from `rsml/core`.
- **`apps/web` installs rsml 3.5.1 from npm** (D-076); the tag-set rules are in `packages/rsml-format`. The vendored 3.5.0 build and its extra editor options are gone (see D-076 for what that cost).
- Format, lint, typecheck and `next build` pass. **The API tests have not run since tagging** (Docker was off): first thing, `pnpm db:up && pnpm check` and fix failures (new tests in `test/tagSets/`, changed `test/tasks/lifecycle.test.ts` and `test/meta.test.ts`).
- **Nothing has been clicked through in a real browser yet** (editor or tagging).

**Demo data:** `../english_001.rsml` (295 cues, a lecture, Lite format with a config block, `bhashacheck = 1.0.0`, `rsml = 3.3.4`) and `../english_001.wav` (341 MB, ~30 min). The WAV is heavy for in-browser decoding; use excerpts when testing the editor.

---

## 2. Next: import (rest of slice 5)

> 2026-12-11: import, RSML download and insights are built (D-059, D-068, D-069). Still open from this section: the toolbar error/warning counters, which wait for a public `findIssues` in rsml.

Goal: start a task's transcript from an existing `.rsml` or `.srt` file, like Lite's setup screen, so files like `english_001.rsml` load straight in.

### 2a. Ask the owner first (design decisions, `CLAUDE.md` §1)

1. **Who can import, and when:** proposed — the current stage's worker or an admin, only while the task isn't completed; importing into a task that already has segments needs `replaceExisting: true` (409 otherwise; Lite's bug 12).
2. **What the file's config block changes:** proposed — the speaker roster goes onto the task (replacing it, ids kept, `next_speaker_id` moved past them); the code-mix language and tag sets are **project** settings, so apply them only if the caller is an admin, or only report them? (Lite applied everything to its single project.) Options: apply for admins / never apply, show a "file uses different tags" notice / ask per import.
3. **Upload path:** the file is small (~50 KB): a JSON body with the file text (limit raise for this route, e.g. 5 MB) vs multipart (design §5 says multipart; would need a multer-like dependency). Recommend JSON text.
4. **UI:** Lite's setup screen (dropzone before the editor) vs an "Import" button in the editor toolbar / task header. Lite parity suggests a setup screen shown when a task has no segments.
5. Optional: create task + import in one go from the upload panel (pair `x.wav` with `x.rsml`).

### 2b. Build (after answers)

- `packages/rsml-format`: port the reader — Lite `../BhashaCheck-Lite/web/js/srt.js` `parseSRT` (CRLF, config block cut from the **last** marker, metadata line `primary=…|verified=…|flagged=…|note=…` incl. legacy `speakers=`, legacy `[bhashacheck-config vN]` cue skipped, word-level lines dropped, note unescaping) and `configText.js` `splitOffConfig` / `textToConfig` / `sanitizeConfig` (accepts only known categories; `default_language` alias). Times → integer ms (round `srtToSeconds`). Unit tests with Lite fixtures, including `english_001.rsml`; round-trip `parse → buildRsml` must be byte-identical for files Lite wrote.
- API: `POST /tasks/:taskId/transcript-import` (design §5) → `{segmentsImported, configApplied, configError?, warnings}`. One transaction under `tasks.edit(...)`: replace speakers (and fix `next_speaker_id`), replace segments (times clamped to the audio; segments < 20 ms dropped with a warning), revisions (`delete` per removed, `create` per new), unknown `primary` → null + warning. Tag sets validated with `rsml/core` (`vocabularyFrom`, `addEntry`); an invalid tag set skips the config but still imports segments (Lite behaviour). Tests: every Lite edge case above, permissions, `replaceExisting`, completed task 409.
- Web: dropzone (reuse `.dropzone` CSS from the upload panel), confirm before replacing, then refetch the task aggregate.
- After import: insights modal (`../BhashaCheck-Lite/web/js/insights.js`, can use `rsml/core` `findTagUses`) and the toolbar error/warning counters (need a public `findIssues` in rsml — another small rsml release).

---

## 3. Waiting on the owner

- **Open:** D-034 (project export: still wanted now that files go to S3?), D-031 (CSV corpus), D-017 (version number), D-016 (doc location).
- **Proposed, to confirm:** D-010–D-013, D-015, D-030, D-041, D-042, D-049, D-051, D-052, D-053, details of D-056, D-057, D-058.
- Infrastructure: production S3 bucket + IAM key, domains, Dokploy.

---

## 4. Gotchas

- **Docker is the owner's.** If Docker Desktop is down (`ECONNREFUSED :5432` or the docker pipe error), ask them; never launch it. If only the containers are stopped, `pnpm db:up`.
- **Shell heredocs in this environment eat backslashes** (`\\n` → `\n`). Write files with the Write/Edit tools when content has backslashes.
- **Turbopack won't follow `link:` deps outside the repo**; that's why rsml is a `file:` dep for now (re-run `pnpm install` after rebuilding rsml).
- **rsml mutates the arrays passed as options**; always pass a fresh vocabulary (`vocabularyOf` in `apps/web/src/lib/tagSets.ts`).
- **Effect events for imperative widgets** (WaveSurfer, rsml): wrap callbacks with `useEffectEvent`, call them inside the effect; never disable `exhaustive-deps`.
- **Never let React render children into an element rsml mutates** (`segmentPanes.tsx` swaps keyed elements).
- **The editor's task query never refetches on its own** (`useTask`); a refetch would overwrite unsaved text. Mutations write the cache; transitions flush autosave first.
- **Lite loads rsml's latest from the CDN**: rsml changes must keep `opts` keys and the internals Lite patches (`_cmComplete`, `_updateStatus`, `renderMode`, `_displaySettings`).
- RustFS (local S3) doesn't enforce signed Content-Type; uploads need the bucket CORS rule (`pnpm storage:setup`). TypeScript pinned to 6.0.x. Escape `|` in markdown tables.

---

## 5. Local setup and click-through

```bash
cd bhashacheck
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up && pnpm storage:setup
pnpm check
pnpm dev        # API :4000
pnpm dev:web    # web :3000
```

Sign in as `admin@example.com` / `change-this-password`; register an annotator and a reviewer in private windows and approve them; add them to a project (Members: Annotator / Reviewer); edit tags under Settings; upload a short WAV, assign both; annotate → Submit for verification → reviewer Send back / Approve → admin Reopen; check `projects/<p>/transcripts/<task>/*.rsml` in the bucket (http://localhost:9000, `bhashacheck` / `bhashacheck-dev-secret`).
