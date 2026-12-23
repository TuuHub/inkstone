# What it makes is the same for every machine, so it is made on the one at hand.
FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine AS build
RUN mkdir /data
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run build:demo

# The demo for everybody, a library for each: `docker build --target demo`.
FROM oven/bun:1.5.0-alpine AS demo
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/demo demo
COPY --from=build /app/src/manual src/manual
COPY --from=build --chown=bun:bun /data /data
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "demo/serve.js"]

# Backups to a drive: one encrypts them and finds what is new, the other brings them there.
FROM restic/restic:0.20.0 AS restic
FROM rclone/rclone:1.76.1 AS rclone

FROM oven/bun:1.5.0-alpine
WORKDIR /app
# Only a public client ID approved for distribution may go into an image.
ARG INKSTONE_UNSPLASH_DEFAULT_BASE64
ENV INKSTONE_UNSPLASH_DEFAULT_BASE64=${INKSTONE_UNSPLASH_DEFAULT_BASE64}
COPY --from=restic /usr/bin/restic /usr/local/bin/
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/
COPY THIRD_PARTY.md ./
COPY --from=build /app/dist dist
COPY --from=build /app/build build
COPY --from=build --chown=bun:bun /data /data
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "build/server/main.js"]
