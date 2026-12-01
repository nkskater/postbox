# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS runtime-files
RUN groupadd --system --gid 1001 postbox && useradd --system --uid 1001 --gid postbox postbox \
    && mkdir -p /data /runtime-bin \
    && ln -s /opt/postbox-cli/cli.mjs /runtime-bin/postbox-cli

# Build the application once on the builder's native architecture.
FROM runtime-files AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Prune host-only runtime files and install the locked package's target prebuild.
FROM build AS standalone
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in amd64) sqlite_arch=x64 ;; *) sqlite_arch="$TARGETARCH" ;; esac; \
    sqlite=.next/standalone/node_modules/better-sqlite3; \
    test -d "$sqlite"; \
    rm -rf "$sqlite/prebuilds" "$sqlite/build" "$sqlite/deps" "$sqlite/src" \
        .next/standalone/node_modules/@img .next/standalone/node_modules/sharp; \
    find .next/standalone/drizzle/meta -type f ! -name _journal.json -delete; \
    install -D "node_modules/better-sqlite3/prebuilds/linux-$sqlite_arch.node" \
        "$sqlite/prebuilds/linux-$sqlite_arch.node"

# The target stage only copies files and never executes a target-platform binary.
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
# Shown under Settings -> Security & about: docker build --build-arg POSTBOX_COMMIT=$(git rev-parse --short HEAD) .
ARG POSTBOX_COMMIT=
ENV NODE_ENV=production \
    POSTBOX_COMMIT=$POSTBOX_COMMIT \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/data/postbox.db
COPY --from=runtime-files /etc/passwd /etc/group /etc/
COPY --from=runtime-files --chown=1001:1001 /data /data
COPY --from=runtime-files /runtime-bin /usr/local/bin
COPY --from=standalone --chown=1001:1001 /app/.next/standalone ./
COPY --from=build --chown=1001:1001 /app/.next/static ./.next/static
COPY --from=build --chown=1001:1001 /app/public ./public
COPY --from=build --chown=1001:1001 /app/dist /opt/postbox-cli
USER postbox
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
