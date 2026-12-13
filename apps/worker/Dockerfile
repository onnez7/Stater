# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app
ENV PNPM_STORE_DIR=/pnpm/store

FROM base AS deps
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml .npmrc ./
COPY apps/worker/package.json ./apps/worker/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/integrations/package.json ./packages/integrations/package.json
COPY packages/validators/package.json ./packages/validators/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --filter @stater/worker... --frozen-lockfile=false

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/core ./packages/core
COPY packages/db ./packages/db
COPY packages/integrations ./packages/integrations
COPY packages/validators ./packages/validators
COPY apps/worker ./apps/worker
RUN pnpm --filter @stater/worker build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/worker/dist ./apps/worker/dist
COPY --from=build /app/apps/worker/package.json ./apps/worker/package.json
CMD ["node", "apps/worker/dist/index.js"]
