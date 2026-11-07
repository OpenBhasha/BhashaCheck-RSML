# BhashaCheck

A platform for annotating speech recordings in RSML. A super admin approves sign-ups and creates projects; project admins upload recordings as tasks and assign them to annotators; annotators work in the BhashaCheck editor (segments, speakers, RSML, speech detection, import/export) and submit. This is the full-stack successor to BhashaCheck Lite.

- Design: [docs/design.md](docs/design.md)
- Decisions: [docs/decisions.md](docs/decisions.md)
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
pnpm dev
```

The API listens on `http://localhost:4000`. Check it with `curl http://localhost:4000/api/v1/health`.

## Scripts

| Command                       | Purpose                                      |
| ----------------------------- | -------------------------------------------- |
| `pnpm db:up` · `pnpm db:down` | Start / stop local PostgreSQL                |
| `pnpm dev`                    | Run the API in watch mode                    |
| `pnpm test`                   | Run all tests (needs `pnpm db:up`)           |
| `pnpm check`                  | Format check, lint, typecheck and tests      |
| `pnpm db:generate`            | Create a migration after changing the schema |
| `pnpm build` · `pnpm start`   | Build and run the production bundle          |

## Layout

```
apps/api              Express + TypeScript API (PostgreSQL via Drizzle)
packages/contracts    Request/response schemas shared by API and web
packages/rsml-format  RSML/SRT reader and writer
docs/                 Design and decisions
docker-compose.yml    Local PostgreSQL
```
