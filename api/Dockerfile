FROM oven/bun:1.2.21 AS bun-bin
FROM node:22-bookworm-slim AS build

COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN bun run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV HOST=0.0.0.0
COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile && mkdir -p /app/uploads && chown node:node /app/uploads
COPY --from=build /app/dist ./dist
COPY migrations ./migrations

# Filesystem production requires IMAGE_UPLOAD_DIR=/app/uploads and a persistent
# volume. R2 production uses server-only bucket credentials instead; legacy
# filesystem images must be migrated before removing their source volume.
USER node
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4100)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
