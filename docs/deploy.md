# Deploying to Dokploy

BhashaCheck runs as two Dokploy **applications** built from this one repository, plus a Dokploy-managed **PostgreSQL** database and an **S3 bucket** for audio. The web application has **watch paths**, so it redeploys only when its files change (D-043); the API redeploys on every push (D-074).

```
browser ──► https://app.<domain>  (web, Next.js, port 3000)
   ├──────► https://api.<domain>  (api, Express, port 4000) ──► PostgreSQL (Dokploy database)
   └──────► S3 bucket (direct upload and playback via presigned URLs) ◄── api (sign, probe, delete)
```

The two hostnames **must share a parent domain** (e.g. `app.bhashacheck.org` and `api.bhashacheck.org`). The refresh cookie is `SameSite=Lax` and only travels between same-site hosts (D-045). Both must be served over HTTPS, because the cookie is `Secure` in production.

Dokploy's labels move between versions; the steps below name the settings by what they do.

---

## 1. Database

1. **Create a database:** Dokploy → _Databases_ → _PostgreSQL_, version 17.
2. Note the **internal connection URL** (for example `postgresql://user:pass@bhashacheck-db:5432/bhashacheck`). The API reaches the database over Dokploy's internal network; don't expose it publicly.
3. Turn on Dokploy's scheduled **backups** for this database.

## 1b. Audio storage (S3)

The API talks to storage only through the S3 API (D-035). Locally that's the RustFS container; in production, real AWS S3. Switching is configuration only.

1. **Create a bucket** in AWS S3 (e.g. `bhashacheck-audio`) in your region. Keep _Block all public access_ **on**: every read and write goes through short-lived signed URLs.
2. **Create an IAM user** for the API (access key, no console). Attach a policy limited to that bucket:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::bhashacheck-audio/*"
       },
       {
         "Effect": "Allow",
         "Action": ["s3:ListBucket", "s3:GetBucketCors", "s3:PutBucketCors"],
         "Resource": "arn:aws:s3:::bhashacheck-audio"
       }
     ]
   }
   ```

3. **Set the CORS rule**, so browsers on `https://app.<domain>` can upload and play audio. Either run, once, from any machine with the production env vars:

   ```bash
   pnpm storage:setup          # from the repo, with apps/api/.env pointing at production values
   # or, inside the running API container (Dokploy → API app → terminal):
   node dist/setup-storage.js
   ```

   or add this rule in the AWS console (bucket → _Permissions_ → _CORS_):

   ```json
   [
     {
       "AllowedOrigins": ["https://app.<domain>"],
       "AllowedMethods": ["GET", "HEAD", "PUT"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

4. With **another S3-compatible provider** (Cloudflare R2, Backblaze B2, a self-hosted RustFS), also set `S3_ENDPOINT`, plus `S3_FORCE_PATH_STYLE=true` if it needs path-style URLs. If browsers reach it at a different address than the API does, set `S3_PUBLIC_ENDPOINT` to the browser-facing one.

## 2. API application

| Setting         | Value                                                  |
| --------------- | ------------------------------------------------------ |
| Source          | GitHub · `OpenBhasha/BhashaCheck-RSML` · branch `main` |
| Build type      | Dockerfile                                             |
| Dockerfile path | `apps/api/Dockerfile`                                  |
| Build context   | `.` (repository root)                                  |
| Watch paths     | none: every push redeploys the API (D-074)             |
| Domain          | `api.<domain>` → container port **4000**, HTTPS on     |
| Health check    | `GET /api/v1/health` (also built into the image)       |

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
| `S3_REGION`            | the bucket's region, e.g. `ap-south-1`                                                |
| `S3_BUCKET`            | the bucket name from step 1b                                                          |
| `S3_ACCESS_KEY_ID`     | the IAM user's access key                                                             |
| `S3_SECRET_ACCESS_KEY` | the IAM user's secret key                                                             |
| `MAX_AUDIO_BYTES`      | optional; default 524288000 (500 MB)                                                  |
| `S3_ENDPOINT` etc.     | only for non-AWS providers (see 1b, step 4)                                           |

Generate each secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

On boot, the API runs pending migrations and then seeds the super admin (D-038). Check the logs for `api listening` and `super admin seed`.

## 3. Web application

| Setting         | Value                                                                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Source          | same repository and branch                                                                                                                      |
| Build type      | Dockerfile                                                                                                                                      |
| Dockerfile path | `apps/web/Dockerfile`                                                                                                                           |
| Build context   | `.` (repository root)                                                                                                                           |
| Watch paths     | `apps/web/**`, `docs/api.md`, `docs/openapi.json`, `packages/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json` |
| Domain          | `app.<domain>` → container port **3000**, HTTPS on                                                                                              |

Environment variables:

| Variable         | Value                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| `API_PUBLIC_URL` | `https://api.<domain>` (read at runtime; no rebuild needed to change it) |

## 4. Check the setup

1. Open `https://api.<domain>/api/v1/health` and expect `{"status":"ok"}`.
2. Open `https://app.<domain>`, sign in with the super admin credentials, and change the password under _Profile_.
3. Register a second account in a private window, then approve it under _Users_.
4. Create a project, add that account as an annotator, upload a recording, and assign it. Sign in as the annotator, open the task and play the audio. If the upload fails at "Uploading", the bucket's CORS rule is missing or names the wrong origin.
5. **Watch paths:** push a commit that only touches `docs/design.md` and confirm only the API redeploys. Then push one that only touches `apps/web/` and confirm both redeploy.

## 5. Deploy after tests (D-101)

`.github/workflows/version.yml` runs the checks on every push to `main`, raises the version, then asks Dokploy to deploy: the API on every push, the web app when its files changed. To switch over:

1. In Dokploy, create an API key (_Profile_ → _API/CLI_).
2. In GitHub → the repository → _Settings_ → _Secrets and variables_ → _Actions_, add `DOKPLOY_URL` (the panel's address), `DOKPLOY_API_KEY`, `DOKPLOY_API_APP_ID` and `DOKPLOY_WEB_APP_ID`. Each application id is at the end of its page address in Dokploy.
3. Turn **Auto Deploy** off on both applications.

Until the secrets are set the action deploys nothing, so keep Auto Deploy on until then. Watch paths don't apply to deploys started this way.

## 6. Later

- **ffmpeg:** the API image installs Debian's `ffmpeg` for waveform peaks (D-060); auto-segmentation (slice 6) will use it too. After deploying this change, run `pnpm audio:peaks` once against production to give existing tasks their peaks.
- **Bulk upload (D-064):** `FFMPEG_CONCURRENCY` (default 2) caps waveform jobs per API process; lower it on a very small VPS.
- **Version history (D-062):** after deploying it, run `pnpm transcripts:versions` once against production so `.rsml` files saved before version history appear as each task's first versions.
- **Rolling back:** redeploy a previous build from the application's _Deployments_ tab. Migrations only move forward, so roll back code, not the schema.
