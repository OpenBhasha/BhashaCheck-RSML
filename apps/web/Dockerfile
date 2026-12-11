FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/rsml-format/package.json packages/rsml-format/
COPY vendor vendor
RUN pnpm install --frozen-lockfile --filter "@bhashacheck/web..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
COPY docs/api.md docs/openapi.json docs/
RUN pnpm --filter @bhashacheck/web build

FROM node:24-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
COPY --from=build /repo/docs ./docs
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
