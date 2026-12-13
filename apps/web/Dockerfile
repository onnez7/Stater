FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS build
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/web ./apps/web
COPY apps/api/package.json ./apps/api/package.json
COPY apps/api/src ./apps/api/src
COPY packages/api-client ./packages/api-client
COPY packages/catalog ./packages/catalog
COPY packages/core ./packages/core
COPY packages/db ./packages/db
COPY packages/integrations ./packages/integrations
COPY packages/shared-hooks ./packages/shared-hooks
COPY packages/ui-tokens ./packages/ui-tokens
COPY packages/validators ./packages/validators
RUN pnpm install --filter @stater/web... --frozen-lockfile=false
RUN pnpm --filter @stater/web build

FROM caddy:2-alpine AS runner
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv/web
EXPOSE 80
