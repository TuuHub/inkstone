FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.5.0-alpine
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/build build
RUN mkdir /data && chown bun:bun /data
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 4680
USER bun
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4680/health || exit 1
CMD ["bun", "build/server/main.js"]
