# What it makes is the same for every machine, so it is made on the one at hand.
FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run build:demo
# Docker keeps in memory what stands beside the things that are taken from here, for the last twenty builds.
# Beside node_modules that was 50 MB each time, so they stand by themselves.
RUN mkdir -p /made/data /made/src && mv dist build demo /made && mv src/manual /made/src

# The demo for everybody, a library for each: `docker build --target demo`.
FROM oven/bun:1.5.0-alpine AS demo
RUN apk upgrade --no-cache
WORKDIR /app
COPY --from=build /made/dist dist
COPY --from=build /made/demo demo
COPY --from=build /made/src/manual src/manual
COPY --from=build --chown=bun:bun /made/data /data
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "demo/serve.js"]

# Backups to a drive: restic encrypts them and finds what is new, rclone brings them there. Whole they are more than
# twice as large, for drives and commands that nothing here asks for. `drives` says what stays.
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine AS go
ARG TARGETARCH
ENV CGO_ENABLED=0 GOARCH=$TARGETARCH
WORKDIR /drives
FROM go AS rclone
COPY drives/rclone .
RUN go mod vendor
RUN go build -trimpath -ldflags '-s -w' -o /made/bin/rclone .
COPY drives/licences.sh /
RUN sh /licences.sh rclone
FROM go AS restic
COPY drives/restic .
RUN go mod vendor && cp all.go vendor/github.com/restic/restic/internal/backend/all/
RUN go build -trimpath -ldflags '-s -w' -tags disable_grpc_modules -o /made/bin/restic github.com/restic/restic/cmd/restic
COPY drives/licences.sh /
RUN sh /licences.sh restic
# Both for a machine that runs Inkstone without Docker: `docker build --target drives --output /usr/local .`
FROM scratch AS drives
COPY --from=rclone /made /
COPY --from=restic /made /

FROM oven/bun:1.5.0-alpine
# What Alpine has mended since Bun made its image.
RUN apk upgrade --no-cache
WORKDIR /app
COPY --from=drives / /usr/local/
COPY THIRD_PARTY.md ./
COPY --from=build /made/dist dist
COPY --from=build /made/build build
COPY --from=build --chown=bun:bun /made/data /data
ENV NODE_ENV=production DATA_DIR=/data INKSTONE_IMAGE=1
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "build/server/main.js"]
