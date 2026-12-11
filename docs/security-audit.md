# API authentication and authorization audit

Date: 2026-12-11 · Commit: `75f3584` · Method: source review of `apps/api`, then live tests against a throwaway database and bucket.

## Verdict

Authentication is sound and per-user, per-project scoping holds. **One high-severity authorization bug should be fixed before real users:** changing an account from admin to annotator does not remove its project admin rights.

## What was tested

670 requests: 67 endpoint cases, each as anonymous, pending, deactivated, super admin, project admin, another project's admin, assigned annotator, unassigned annotator, assigned reviewer and an outsider.

- 662 returned the expected result.
- 4 were an artefact of the test (the super admin acting on a made-up user id gets 404, which is correct).
- 4 are finding 9 below.
- No request returned another project's or another user's data. Success responses that were checked matched their schemas.

In place and working: every non-public route needs a bearer token; status and account type are re-read on each request; pending and deactivated accounts are blocked; nested ids (segment, speaker, version) are filtered by task; JWTs pin HS256, issuer and audience, with separate secrets; refresh tokens are hashed, rotated and revoked on reuse; passwords use bcrypt; sign-in is rate limited.

## Findings

| #   | Severity | Finding                                                 |
| --- | -------- | ------------------------------------------------------- |
| 1   | High     | A demoted admin keeps admin rights in their projects    |
| 2   | Medium   | Super admin seeding promotes a pre-registered account   |
| 3   | Low      | Submit can succeed for a just-unassigned worker         |
| 4   | Low      | Access tokens survive logout and password change        |
| 5   | Low      | No throttle on password change                          |
| 6   | Low      | Signed links outlive removal; upload URL stays writable |
| 7   | Low      | 10 MiB bodies are parsed before authentication          |
| 8   | Low      | Example JWT secrets are accepted in production          |
| 9   | Info     | Project delete returns 404 where the design says 403    |

### 1. A demoted admin keeps admin rights (High)

`changeRole` in `apps/api/src/modules/users/users.service.ts` updates only `users.role`. Project rights are read from `project_members.role` (`modules/access/access.service.ts`), which is left unchanged. The web app's user admin page offers this role change.

**Reproduced:** after `PATCH /users/{id} {"role":"annotator"}`, the account still had `access: manage`, listed members with their emails (200), added a member (201) and deleted a task (204).

**Fix options:**

- **A (recommended):** return 409 while the account has memberships that don't fit the new type. One check, nothing changes silently.
- **B:** remove or convert those memberships in the same transaction and release the tasks.
- **C:** grant `manage` only when both the account type and the member role are `admin`. This must change `access.service.ts` and the project list query.

Find accounts already affected:

```sql
select u.email, u.role as account_type, m.project_id, m.role as member_role
from project_members m
join users u on u.id = m.user_id
where (u.role = 'admin') <> (m.role = 'admin');
```

### 2. Seeding promotes a pre-registered account (Medium)

If an account with `SUPER_ADMIN_EMAIL` already exists, `seedSuperAdmin` makes it super admin and keeps its password. Sign-up is open and emails are not verified.

**Reproduced:** register `owner@…` with any password, then restart with `SUPER_ADMIN_EMAIL=owner@…`. The registrant's password now signs in as super admin.

It needs the address to be registered before the variable first names it. Promotion is decided behaviour (D-038), so this is your call. **Suggested:** on promotion only, set the password from the environment and revoke that account's sessions; or refuse to promote and log an error.

### 3. Submit races a reassignment (Low)

`submit` and `send-back` check the worker before locking the task, and `lockAndCommit` (`modules/workflow/workflow.service.ts`) rechecks only stage and status. `start` has the same gap.

**Reproduced** by holding the row lock: the annotator's submit waited, the task was reassigned, and the submit still returned 200. The window is milliseconds in normal use. **Fix:** repeat the worker check on the locked row.

### 4. Access tokens survive logout and password change (Low)

Both revoke refresh tokens only; an issued access token returned 200 afterwards, for up to 15 minutes. This is normal for stateless JWTs. Deactivation does take effect at once. **Fix if needed:** a per-user token version checked in `requireAuth`, which already loads the user.

### 5. No throttle on password change (Low)

60 wrong `currentPassword` values on `PATCH /me/password` all returned 422. Someone holding a stolen access token could guess the password. `/auth/refresh` and `/auth/logout` are also unlimited, although design.md §7 says `/auth/*` is limited. **Fix:** apply the limiter to `/me/password`.

### 6. Storage links outlive permissions (Low)

- An audio URL issued before a member was removed still returned 200 (up to `AUDIO_URL_TTL_SECONDS`, 1 hour).
- The upload URL still accepted a same-size overwrite after the task was created, so the file can change after it was probed. Only admins receive this URL; tested on RustFS.

**Fix if needed:** shorten the TTLs; copy the object to a new key after probing.

### 7. Large bodies parsed before authentication (Low)

`app.ts` mounts the 10 MiB parsers for task creation and transcript import ahead of `requireAuth`. An anonymous 3 MiB body to task creation was read and then rejected with 401; elsewhere it is refused at 1 MiB. **Fix:** move these parsers into the routers, after authentication and `requireManage`.

### 8. Example secrets pass validation (Low)

`config/env.ts` requires 32 characters and two different values, which the placeholders in `.env.example` satisfy. Found by reading the code. **Fix:** reject values starting with `dev-only-` when `NODE_ENV=production`.

### 9. Project delete returns 404 to members (Info)

`DELETE /projects/{id}` uses `requireRole`, so members who can see the project get 404; design.md §2 says 403. Nothing is exposed.

## Not covered

Dependency vulnerabilities, the web app (XSS, client storage), the production deployment (TLS, proxy, S3 bucket policy and CORS), and denial of service by load.
