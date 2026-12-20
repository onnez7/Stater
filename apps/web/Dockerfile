# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app
ENV PNPM_STORE_DIR=/pnpm/store

FROM base AS deps
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json
COPY packages/catalog/package.json ./packages/catalog/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/integrations/package.json ./packages/integrations/package.json
COPY packages/shared-hooks/package.json ./packages/shared-hooks/package.json
COPY packages/ui-tokens/package.json ./packages/ui-tokens/package.json
COPY packages/validators/package.json ./packages/validators/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --filter @upside/web... --frozen-lockfile=false

FROM deps AS build
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
COPY tsconfig.base.json ./
COPY apps/web ./apps/web
COPY apps/api/src ./apps/api/src
COPY packages/api-client ./packages/api-client
COPY packages/catalog ./packages/catalog
COPY packages/core ./packages/core
COPY packages/db ./packages/db
COPY packages/integrations ./packages/integrations
COPY packages/shared-hooks ./packages/shared-hooks
COPY packages/ui-tokens ./packages/ui-tokens
COPY packages/validators ./packages/validators
RUN pnpm --filter @upside/web exec vite build

FROM caddy:2-alpine AS runner
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv/web
EXPOSE 80
