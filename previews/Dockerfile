# The door and the keeper in one image: `docker compose up -d --build` in this folder.
FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build:previews

FROM oven/bun:1.5.0-alpine
RUN apk upgrade --no-cache
WORKDIR /app
COPY --from=build /app/build/previews .
# The door writes in the one, and the keeper in the other.
RUN mkdir /data /state && chown bun:bun /data
ENV NODE_ENV=production DATA_DIR=/data STATE_DIR=/state
EXPOSE 4690
CMD ["bun", "door.js"]
