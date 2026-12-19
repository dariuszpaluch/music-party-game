# Node 24 on Alpine, pinned by version and digest. pnpm comes from corepack, pinned by `packageManager` in package.json.
FROM node:24.24.0-alpine3.25@sha256:315dfd2667ee8871f17e3ff68ceb3712a85c42f50356853103d1d341e7b5fb70 AS base
RUN corepack enable
WORKDIR /app
# Download packages using only the lockfile - this layer stays cached until dependencies change
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

# Production dependencies only. Cached until package.json or the lockfile changes.
FROM base AS prod-deps
# pnpm fetch left node_modules with the dev packages - start from an empty one (the store stays)
RUN rm -rf node_modules && pnpm install --prod --offline --frozen-lockfile

FROM base AS build
COPY . .
RUN pnpm install --offline --frozen-lockfile
RUN pnpm build

FROM node:24.24.0-alpine3.25@sha256:315dfd2667ee8871f17e3ff68ceb3712a85c42f50356853103d1d341e7b5fb70
# The folder default keeps the old name DECKS_DIR: a DECKS_DIR or COLLECTIONS_DIR set at run time then still wins.
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data DECKS_DIR=/decks
RUN mkdir -p /data && chown node:node /data
WORKDIR /app
COPY package.json LICENSE THIRD_PARTY_NOTICES.md ./
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=build /app/build build
# The Sentry browser files, served by src/server/core/server.ts
COPY vendor vendor
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO /dev/null "http://127.0.0.1:$PORT/healthz" || exit 1
CMD ["node", "build/main.js"]
