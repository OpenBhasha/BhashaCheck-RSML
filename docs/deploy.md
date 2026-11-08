# Deploying to Dokploy

BhashaCheck runs as two Dokploy **applications** built from this one repository, plus a Dokploy-managed **PostgreSQL** database. Each application has **watch paths**, so a push redeploys only the app whose files changed (D-043).

```
browser ──► https://app.<domain>  (web, Next.js, port 3000)
   └──────► https://api.<domain>  (api, Express, port 4000) ──► PostgreSQL (Dokploy database)
```

The two hostnames **must share a parent domain** (e.g. `app.bhashacheck.org` and `api.bhashacheck.org`). The refresh cookie is `SameSite=Lax` and only travels between same-site hosts (D-045). Both must be served over HTTPS, because the cookie is `Secure` in production.

Dokploy's labels move between versions; the steps below name the settings by what they do.

---

## 1. Database

1. **Create a database:** Dokploy → _Databases_ → _PostgreSQL_, version 17.
2. Note the **internal connection URL** (for example `postgresql://user:pass@bhashacheck-db:5432/bhashacheck`). The API reaches the database over Dokploy's internal network; don't expose it publicly.
3. Turn on Dokploy's scheduled **backups** for this database.

## 2. API application

| Setting         | Value                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Source          | GitHub · `OpenBhasha/BhashaCheck-RSML` · branch `main`                                                      |
| Build type      | Dockerfile                                                                                                  |
| Dockerfile path | `apps/api/Dockerfile`                                                                                       |
| Build context   | `.` (repository root)                                                                                       |
| Watch paths     | `apps/api/**`, `packages/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json` |
| Domain          | `api.<domain>` → container port **4000**, HTTPS on                                                          |
| Health check    | `GET /api/v1/health` (also built into the image)                                                            |

Environment variables:

| Variable               | Value                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `NODE_ENV`             | `production`                                                                          |
| `DATABASE_URL`         | the internal URL from step 1                                                          |
| `WEB_ORIGIN`           | `https://app.<domain>`, exactly as the browser sees it                                |
| `TRUST_PROXY_HOPS`     | `1` (Dokploy's Traefik sits in front; needed for correct client IPs in rate limiting) |
| `JWT_ACCESS_SECRET`    | random, ≥ 32 chars                                                                    |
| `JWT_REFRESH_SECRET`   | random, ≥ 32 chars, different from the access secret                                  |
| `SUPER_ADMIN_NAME`     | e.g. `Super Admin`                                                                    |
| `SUPER_ADMIN_EMAIL`    | the super admin's email                                                               |
| `SUPER_ADMIN_PASSWORD` | initial password (8+ chars); change it in the app after first sign-in                 |
| `LOG_LEVEL`            | `info`                                                                                |

Generate each secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

On boot, the API runs pending migrations and then seeds the super admin (D-038). Check the logs for `api listening` and `super admin seed`.

## 3. Web application

| Setting         | Value                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Source          | same repository and branch                                                                                  |
| Build type      | Dockerfile                                                                                                  |
| Dockerfile path | `apps/web/Dockerfile`                                                                                       |
| Build context   | `.` (repository root)                                                                                       |
| Watch paths     | `apps/web/**`, `packages/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json` |
| Domain          | `app.<domain>` → container port **3000**, HTTPS on                                                          |

Environment variables:

| Variable         | Value                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| `API_PUBLIC_URL` | `https://api.<domain>` (read at runtime; no rebuild needed to change it) |

## 4. Check the setup

1. Open `https://api.<domain>/api/v1/health` and expect `{"status":"ok"}`.
2. Open `https://app.<domain>`, sign in with the super admin credentials, and change the password under _Profile_.
3. Register a second account in a private window, then approve it under _Users_.
4. **Watch paths:** push a commit that only touches `docs/` and confirm neither app redeploys. Then push one that only touches `apps/web/` and confirm only the web app redeploys.

## 5. Later

- **Audio storage (phase 5):** S3-compatible bucket variables (`S3_*`) and `MAX_AUDIO_BYTES` get added to the API; the API image will gain `ffmpeg`.
- **Rolling back:** redeploy a previous build from the application's _Deployments_ tab. Migrations only move forward, so roll back code, not the schema.
