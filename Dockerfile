FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CI=true
RUN npm install --global --ignore-scripts pnpm@10.28.2
FROM base AS dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
FROM dependencies AS build
COPY . .
RUN node scripts/prepare-ui.mjs
RUN --network=none pnpm exec tsc --noEmit --incremental false
RUN --network=none pnpm build
FROM node:22-bookworm-slim AS extractor
WORKDIR /worker
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils util-linux qpdf tesseract-ocr tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
COPY --chown=node:node scripts/pdf-worker.mjs ./pdf-worker.mjs
USER node
CMD ["node","pdf-worker.mjs"]

FROM base AS app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/package.json /app/next.config.mjs ./
COPY --from=build --chown=node:node /app/scripts ./scripts
USER node
CMD ["node","node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port","3000"]
