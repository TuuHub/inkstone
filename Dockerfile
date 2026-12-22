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

FROM oven/bun:1.5.0-alpine
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/build build
COPY --from=build --chown=bun:bun /data /data
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "build/server/main.js"]
