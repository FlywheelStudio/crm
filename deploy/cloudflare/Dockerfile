# The app, the API and the agent in one image, for deploy/cloudflare.
# Built from the root of the repo.
FROM oven/bun:1.3.12-slim AS bun

FROM node:24-slim AS base
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates openssl tini \
	&& rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /crm

FROM base AS build
# Prisma reads this to generate its client and Better Auth to load. Nothing
# connects while building, and none of it reaches the final image.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build \
	BETTER_AUTH_SECRET=only-used-while-building-the-image \
	NEXT_TELEMETRY_DISABLED=1 \
	WORKFLOW_WORLD=@workflow/world-postgres
COPY . .
RUN bun install --frozen-lockfile
# `bun build` writes NODE_ENV into the bundle, so setting it later is too late:
# the API would run in development mode, without secure cookies.
RUN cd apps/api && NODE_ENV=production bun run build
RUN cd apps/app && node node_modules/next/dist/bin/next build && rm -rf .next/cache
RUN cd apps/agent && node node_modules/.bin/eve build

FROM base
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /crm /crm
USER node
# Started through tini so that a stop reaches all three processes.
ENTRYPOINT ["/usr/bin/tini", "-g", "--"]
CMD ["bash", "deploy/cloudflare/start.sh"]
