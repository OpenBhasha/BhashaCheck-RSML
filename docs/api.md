# BhashaCheck API

REST API for BhashaCheck (`GET /meta` gives the running version). Machine-readable spec: [openapi.json](openapi.json) (OpenAPI 3.1, all 73 operations with request and response schemas).

- **Base URL:** `http://localhost:4000/api/v1` locally.
- **Format:** JSON in and out, camelCase fields, UUID ids (speaker ids are small integers). Times inside audio are integer milliseconds; timestamps are ISO 8601.
- **Request id:** every response carries `x-request-id`.
- **CORS:** only `WEB_ORIGIN`, with credentials.

## Authentication

| Token         | Where it goes                                                                                   | Lifetime   |
| ------------- | ----------------------------------------------------------------------------------------------- | ---------- |
| Access token  | `Authorization: Bearer <token>`                                                                 | 15 minutes |
| Refresh token | httpOnly cookie `bhashacheck_refresh` (path `/api/v1/auth`, SameSite=Lax, Secure in production) | 30 days    |

1. `POST /auth/register` creates a `pending` account.
2. A super admin approves it as `super_admin`, `admin` or `annotator`.
3. `POST /auth/login` returns `{accessToken, user}` and sets the cookie.
4. When a call returns 401, `POST /auth/refresh` (cookie only) returns a new access token and rotates the cookie. Reusing an old refresh token revokes that whole login.
5. `POST /auth/logout` revokes the login. An access token already issued keeps working until it expires.

Account status and type are re-read on every request, so deactivating someone takes effect immediately.

`/auth/register` and `/auth/login` share one limit of 20 requests per 15 minutes per IP (`AUTH_RATE_LIMIT_MAX`). Behind a proxy, set `TRUST_PROXY_HOPS`.

## Quick start

Sign in and keep the cookie. Fill in `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` from `apps/api/.env`.

```bash
BASE=http://localhost:4000/api/v1
COOKIES="${TMPDIR:-/tmp}/bhashacheck-cookies.txt"
TOKEN=$(curl -s -c "$COOKIES" "$BASE/auth/login" \
  -H 'content-type: application/json' \
  -d '{"email":"<SUPER_ADMIN_EMAIL>","password":"<SUPER_ADMIN_PASSWORD>"}' |
  node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
```

Create a project:

```bash
curl -s "$BASE/projects" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"name":"Demo"}'
```

Refresh the access token:

```bash
curl -s -b "$COOKIES" -c "$COOKIES" -X POST "$BASE/auth/refresh"
```

## Uploading a recording

Audio goes straight to S3, not through the API.

1. `POST /projects/{projectId}/task-uploads` with `{fileName, contentType, sizeBytes}` returns `{uploadUrl, storageKey, headers, expiresAt}`.
2. `PUT` the bytes to `uploadUrl` with exactly those `headers`. The size must match `sizeBytes`.
3. `POST /projects/{projectId}/tasks` with `{storageKey, originalName, name?, transcript?: {fileName, text}}`. The server probes the file and returns 415 if it is not audio.

Download links (`audio.url`, `audio.peaksUrl`, version downloads) are signed and last `AUDIO_URL_TTL_SECONDS` (1 hour).

## Roles and permissions

An account has one **type** (`super_admin`, `admin`, `annotator`) and one **status** (`pending`, `approved`, `rejected`, `deactivated`). Inside a project, a member has a **member role** (`admin`, `annotator`, `reviewer`, `viewer`). A `viewer` sees every task and changes nothing (D-088). Project and task rights come from the member role, except for super admins, who have every right in every project. One super admin is **root** (`isRoot` on a user): only root can change or deactivate another super admin, and nobody can change root or their own account through `/users` (D-099). Separately, a single task can be shared for viewing only with the project's annotators, reviewers and viewers (D-087, D-103).

| Status                    | Allowed                                               |
| ------------------------- | ----------------------------------------------------- |
| `approved`                | Whatever the account type and membership allow        |
| `pending`                 | `/auth/me`, `/auth/refresh`, `/auth/logout`; else 403 |
| `rejected`, `deactivated` | 403 everywhere, including login                       |

| Action                                       | Super admin | Project admin | Annotator          | Reviewer  |
| -------------------------------------------- | ----------- | ------------- | ------------------ | --------- |
| Manage accounts                              | yes         |               |                    |           |
| Create, rename, delete projects              | yes         |               |                    |           |
| Add or remove project admins                 | yes         |               |                    |           |
| Add or remove annotators and reviewers       | yes         | yes           |                    |           |
| Tag sets and code-mixing language (change)   | yes         | yes           |                    |           |
| Upload, rename, delete, assign, reopen tasks | yes         | yes           |                    |           |
| See a project                                | all         | own           | own                | own       |
| See a task, its history and audio            | all         | in project    | assigned to them   | reviewing |
| Edit, start, submit during transcription     | yes         | yes           | assigned to them   | read only |
| Edit, start, submit during verification      | yes         | yes           | read only          | reviewing |
| Send back to annotator                       | yes         | yes           |                    | reviewing |
| Import a transcript                          | yes         | yes           | transcription only |           |
| Share a task for viewing                     | yes         | yes           |                    |           |

`POST /tasks/{taskId}/people` takes `{userId, access: "view"}` or `{userId, access: "edit", roles}` per person. `edit` makes them the task's annotator or reviewer (one each), adding them to the project with that role if needed. The whole list is applied, or none of it.

A **viewer** of a shared task, member or not, can open it, play the audio, read and download the transcript and see its versions and edits, but changes nothing and doesn't see anyone's active time. A viewer who isn't a member sees the project with only the shared tasks. Removing a member also removes what was shared with them in that project.

Every admin of a project, and every super admin, can also be assigned as a task's annotator or reviewer (D-098).

An annotator account can hold the `annotator` role, the `reviewer` role or both in a project, and may annotate and review the same task.

Every person's edits are kept as versions. A run of edits becomes an `edited` version when someone else starts editing, after 5 idle minutes, before a transcript import, or when the version list is read. It is written lazily: the file appears at the first of those events.

## Errors

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "Invalid request",
    "details": [{ "path": "name", "message": "..." }]
  }
}
```

| HTTP | Code                | Meaning                                              |
| ---- | ------------------- | ---------------------------------------------------- |
| 400  | `VALIDATION`        | Malformed body, query or path parameter              |
| 401  | `UNAUTHORIZED`      | Missing, invalid or expired token; wrong credentials |
| 403  | `FORBIDDEN`         | Account status, or visible to you but not changeable |
| 404  | `NOT_FOUND`         | Missing, or not visible to you                       |
| 409  | `CONFLICT`          | State does not allow it (completed task, duplicate)  |
| 413  | `PAYLOAD_TOO_LARGE` | Body or file over the limit                          |
| 415  | `UNSUPPORTED_MEDIA` | Uploaded file is not readable audio                  |
| 422  | `RULE_VIOLATION`    | Well-formed input that breaks a domain rule          |
| 429  | `RATE_LIMITED`      | Too many sign-up or sign-in attempts                 |
| 500  | `INTERNAL`          | Unexpected, including a failed RSML file write       |

## Limits

| Item            | Limit                                                  |
| --------------- | ------------------------------------------------------ |
| JSON body       | 1 MiB (10 MiB for task creation and transcript import) |
| Audio file      | 500 MiB (`MAX_AUDIO_BYTES`)                            |
| Transcript text | 5,242,880 characters                                   |
| Segment `rsml`  | 20,000 characters; `note` 2,000; minimum length 20 ms  |
| Names           | 200 characters; description 2,000; commit message 500  |
| Password        | 8 characters minimum, 72 bytes maximum                 |

## Endpoints

Who can call each one: **Public**, **Signed in** (pending or approved), **Approved**, **SA** (super admin), **Admin** (project admin or SA), **Member**, **Viewer** (can see the task), **Worker** (current stage's annotator or reviewer, or Admin).

### Meta, auth and your account

| Method  | Path              | Who       | Body → response                                         |
| ------- | ----------------- | --------- | ------------------------------------------------------- |
| GET     | `/health`         | Public    | `{status}`                                              |
| GET     | `/meta`           | Public    | `{bhashacheckVersion, rsmlVersion}`                     |
| POST    | `/auth/register`  | Public    | `{name, email, password}` → 201 `{user}`                |
| POST    | `/auth/login`     | Public    | `{email, password}` → `{accessToken, user}`             |
| POST    | `/auth/refresh`   | Cookie    | → `{accessToken}`                                       |
| POST    | `/auth/logout`    | Cookie    | → 204                                                   |
| GET     | `/auth/me`        | Signed in | `{user}`                                                |
| PATCH   | `/me`             | Approved  | `{name}` → `{user}`                                     |
| PATCH   | `/me/password`    | Approved  | `{currentPassword, newPassword}` → `{accessToken}`      |
| GET/PUT | `/me/preferences` | Approved  | `{zoom, speed, fontSize, renderMode, hideDisfluencies}` |

### Users

| Method | Path                             | Who            | Notes                                             |
| ------ | -------------------------------- | -------------- | ------------------------------------------------- |
| GET    | `/users?status=&role=`           | SA             | `{users}`                                         |
| PATCH  | `/users/{userId}`                | SA             | `{role: "super_admin" \| "admin" \| "annotator"}` |
| POST   | `/users/{userId}/approve`        | SA             | `{role}`, as above; pending or rejected           |
| POST   | `/users/{userId}/reject`         | SA             | from pending                                      |
| POST   | `/users/{userId}/deactivate`     | SA             | from approved; revokes refresh tokens             |
| POST   | `/users/{userId}/reactivate`     | SA             | from deactivated                                  |
| POST   | `/users/{userId}/password-reset` | SA, limited PA | `{token, expiresAt}`; one hour, one use           |
| POST   | `/users/{userId}/view-as`        | SA, limited PA | `{accessToken, user}`; read only                  |
| POST   | `/auth/password-reset/lookup`    | link           | `{token}` → `{name, email}`                       |
| POST   | `/auth/password-reset`           | link           | `{token, newPassword}`; signs in                  |

A project admin is limited to annotator accounts whose every project that admin runs. A `view-as` token allows only GET requests (anything else is 403) and is re-checked on every request.

Changing root or yourself returns 409; a super admin other than root changing another super admin gets 403.

### Projects, members and tag sets

| Method | Path                                                              | Who      | Notes                                            |
| ------ | ----------------------------------------------------------------- | -------- | ------------------------------------------------ |
| GET    | `/projects`                                                       | Approved | Yours (SA: all), with `access` and `taskCounts`  |
| POST   | `/projects`                                                       | SA       | `{name, description?}` → 201                     |
| GET    | `/projects/{projectId}`                                           | Member   |                                                  |
| PATCH  | `/projects/{projectId}`                                           | Admin    | `name` and `description` are SA only             |
| DELETE | `/projects/{projectId}`                                           | SA       | 204; removes tasks and files                     |
| GET    | `/projects/{projectId}/members`                                   | Admin    | `{members}`, including every super admin         |
| GET    | `/projects/{projectId}/member-candidates?role=`                   | Admin    | `role` optional; `role=admin` is SA only         |
| POST   | `/projects/{projectId}/members`                                   | Admin    | `{members: [{userId, roles}]}` → 201 `{members}` |
| PATCH  | `/projects/{projectId}/members/{userId}`                          | Admin    | `{roles}` → `{member, unassignedTasks}`          |
| DELETE | `/projects/{projectId}/members/{userId}`                          | Admin    | `{unassignedTasks}`                              |
| GET    | `/projects/{projectId}/tag-sets`                                  | Member   | `{tagSets}`                                      |
| POST   | `/projects/{projectId}/tag-sets/{category}/entries`               | Admin    | `{value, label?}`                                |
| DELETE | `/projects/{projectId}/tag-sets/{category}/entries/{value}`       | Admin    |                                                  |
| GET    | `/projects/{projectId}/tag-sets/{category}/entries/{value}/usage` | Admin    | `{segments, tasks}`                              |
| POST   | `/projects/{projectId}/tag-sets/{category}/reset`                 | Admin    |                                                  |

A project has four switches, changed with `PATCH`: `rsmlEnabled`, `annotatorFilters`, `annotatorSorting` and `navigationButtons` (D-092, D-096).

Categories: `hesitations`, `isolatedParalinguistics`, `isolatedOther`, `disfluencySpans`, `paralinguisticSpans`, `prosodySpans`, `entities`, `languages`, `dialects`, `domains`, `accents`.

### Tasks and workflow

A task moves through two stages, `transcription` then `verification`, with status `unassigned`, `assigned`, `in_progress` or `completed`.

| Method | Path                                                     | Who             | Notes                                                |
| ------ | -------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| GET    | `/projects/{projectId}/tasks?stage=&status=&assigneeId=` | Member          | Others get only their own and shared tasks           |
| POST   | `/projects/{projectId}/task-uploads`                     | Admin           | Signed upload URL                                    |
| POST   | `/projects/{projectId}/tasks`                            | Admin           | Create from an upload                                |
| GET    | `/tasks/{taskId}`                                        | Viewer          | Task, project, audio, speakers, segments, `canEdit`  |
| PATCH  | `/tasks/{taskId}`                                        | Admin           | `{name}`                                             |
| DELETE | `/tasks/{taskId}`                                        | Admin           | 204                                                  |
| GET    | `/tasks/{taskId}/audio`                                  | Viewer          | Fresh signed links                                   |
| POST   | `/tasks/{taskId}/assign`                                 | Admin           | `{userId \| null}`; transcription only               |
| POST   | `/tasks/{taskId}/assign-reviewer`                        | Admin           | `{userId \| null}`; before completion                |
| POST   | `/tasks/{taskId}/start`                                  | Worker          | `assigned` → `in_progress`                           |
| POST   | `/tasks/{taskId}/submit`                                 | Worker          | `{message?}`; next stage, or `completed`             |
| POST   | `/tasks/{taskId}/send-back`                              | Reviewer, Admin | `{message?}`; back to transcription                  |
| POST   | `/tasks/{taskId}/reopen`                                 | Admin           | `completed` → verification                           |
| GET    | `/tasks/{taskId}/viewers`                                | Admin           | `{viewers: [{user, addedAt}]}`                       |
| GET    | `/tasks/{taskId}/viewer-candidates`                      | Admin           | `{users}` in the project the task can be shared with |
| POST   | `/tasks/{taskId}/people`                                 | Admin           | `{people}` → 201 `{task, viewers}`                   |
| DELETE | `/tasks/{taskId}/viewers/{userId}`                       | Admin           | 204                                                  |

Each task carries `metadata`, the string pairs from the `[metadata]` section of its transcript file. It is set when a task is created with a transcript, and replaced when an admin imports a file that has the section. It can be edited with `PUT /tasks/{taskId}/metadata`. Each task also carries `scores`: the mean, min and max of every numeric value on its segments' metadata lines. `progress` counts its segments (transcribed, verified, flagged) and speakers, and gives speech, verified and active time in milliseconds, plus word counts, average segment and minute WER against the imported text and words Δ.

### Speakers and segments

All of these need Worker. A completed task returns 409. The worker's first edit moves an `assigned` task to `in_progress`.

| Method | Path                                                   | Body → response                                                             |
| ------ | ------------------------------------------------------ | --------------------------------------------------------------------------- |
| PUT    | `/tasks/{taskId}/metadata`                             | `{metadata}` → `{task}`; replaces all the pairs                             |
| POST   | `/tasks/{taskId}/speakers`                             | `{gender, language}` → 201 `{speaker}`                                      |
| PATCH  | `/tasks/{taskId}/speakers/{speakerId}`                 | `{gender?, language?}`                                                      |
| DELETE | `/tasks/{taskId}/speakers/{speakerId}`                 | `{unassignedSegments}`; speaker 1 cannot be deleted                         |
| POST   | `/tasks/{taskId}/speakers/{speakerId}/fill-unassigned` | `{updated}`                                                                 |
| POST   | `/tasks/{taskId}/segments`                             | `{startMs, endMs, speakerId?}` → 201 `{segment}`                            |
| PATCH  | `/tasks/{taskId}/segments/{segmentId}`                 | any of `startMs, endMs, rsml, speakerId, verified, reviewed, flagged, note` |
| DELETE | `/tasks/{taskId}/segments/{segmentId}`                 | 204                                                                         |
| POST   | `/tasks/{taskId}/segments/{segmentId}/merge-next`      | `{segment, removedId}`                                                      |
| POST   | `/tasks/{taskId}/segments/{segmentId}/split`           | `{atMs}` → `{updated, created}`                                             |
| POST   | `/tasks/{taskId}/segments/verify-all`                  | `{verified}` → `{updated}`                                                  |

Only the task's assigned annotator can change `verified`, and only its assigned reviewer can change `reviewed`; anyone else, admins included, gets 403. `reviewed` is refused (422) during transcription. A change to a segment's times, text or speaker by anyone but the reviewer clears `reviewed`. Approving a task is refused (422) until every segment is reviewed; sending it back is not (D-089). `reviewed` is not written into RSML files.

### History and import

| Method | Path                                             | Who                                  | Notes                                                                                                         |
| ------ | ------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/tasks/{taskId}/revisions?cursor=`              | Viewer                               | 50 per page, `nextCursor`                                                                                     |
| GET    | `/tasks/{taskId}/segments/{segmentId}/revisions` | Viewer                               |                                                                                                               |
| GET    | `/tasks/{taskId}/versions`                       | Viewer                               | RSML versions; saves pending edits first                                                                      |
| GET    | `/tasks/{taskId}/versions/{number}`              | Viewer                               | `{version, download: {url, expiresAt}}`                                                                       |
| POST   | `/tasks/{taskId}/transcript-import`              | Admin, or annotator in transcription | `{text, fileName?, replaceExisting}`                                                                          |
| PATCH  | `/tasks/{taskId}/defaults`                       | Worker                               | `defaultDialect`, `defaultAccent`, `defaultDomain` (a code or `null` for the project's); returns `{defaults}` |
| GET    | `/tasks/{taskId}/export`                         | Viewer                               | Current transcript, `.rsml` attachment                                                                        |

### Progress

| Method | Path                             | Who      | Notes                                |
| ------ | -------------------------------- | -------- | ------------------------------------ |
| GET    | `/progress`                      | Approved | `?from=&to=&group=&timeZone=&stage=` |
| GET    | `/projects/{projectId}/progress` | Member   | Same query and response; one project |

`from` and `to` are optional inclusive `YYYY-MM-DD` dates in `timeZone` (an IANA name), at most 366 days apart when both are given; leave them out for all time. `group` is `day`, `week` (Monday first) or `month`. The response is `{people: [{id, name, total, periods: [{start, ...}]}]}` with `activeMs`, `tasks`, `audioMs`, `segments`, `speechMs` and `submitted`. `audioMs` and `speechMs` count verified work only. `stage` is optional: `transcription` counts annotation work only, `verification` review work only. Every approved project member the caller can see is listed, with zeros if they did nothing (with a `stage`, members holding that role). The super admin sees everyone; a project admin sees everyone in the projects they run and their own work elsewhere; everyone else sees only themselves.

`everyone: {total, periods}` is the aggregate of the work the caller can see. Tasks, segments, audio and speech are counted once however many people worked on them; active time and submissions add up (D-091).

## Not implemented

The design also describes project export and segmentation jobs. These routes do not exist yet and return 404.
