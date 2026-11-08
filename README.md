# BhashaCheck

A platform for annotating speech recordings in RSML. A super admin approves sign-ups and creates projects; project admins upload recordings as tasks and assign them to annotators; annotators work in the BhashaCheck editor (segments, speakers, RSML, speech detection, import/export) and submit. This is the full-stack successor to BhashaCheck Lite.

- Design: [docs/design.md](docs/design.md)
- Decisions: [docs/decisions.md](docs/decisions.md)
- Deployment (Dokploy): [docs/deploy.md](docs/deploy.md)
- Rules for contributors and Claude: [CLAUDE.md](CLAUDE.md)

## Requirements

- Node.js ≥ 22.12
- pnpm 10 (`corepack enable`)
- Docker (local PostgreSQL)
- ffmpeg on `PATH` (needed from the task-upload phase)

## Getting started

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up
pnpm dev        # API on http://localhost:4000
pnpm dev:web    # web app on http://localhost:3000 (second terminal)
```

Sign in with the `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` from `apps/api/.env`.

## Scripts

| Command                               | Purpose                                      |
| ------------------------------------- | -------------------------------------------- |
| `pnpm db:up` · `pnpm db:down`         | Start / stop local PostgreSQL                |
| `pnpm dev` · `pnpm dev:web`           | Run the API / web app in watch mode          |
| `pnpm test`                           | Run all tests (needs `pnpm db:up`)           |
| `pnpm check`                          | Format check, lint, typecheck and tests      |
| `pnpm db:generate --name=<what>`      | Create a migration after changing the schema |
| `pnpm build`                          | Build both apps                              |
| `pnpm docker:api` · `pnpm docker:web` | Build the production images                  |

## Layout

```
apps/api              Express + TypeScript API (PostgreSQL via Drizzle)
apps/web              Next.js web app (Bootstrap 5, TanStack Query)
packages/contracts    Request/response schemas shared by API and web
packages/rsml-format  RSML/SRT reader and writer
docs/                 Design, decisions, deployment
docker-compose.yml    Local PostgreSQL
```
