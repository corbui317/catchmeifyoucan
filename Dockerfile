FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci
COPY packages/shared packages/shared
COPY packages/server packages/server
RUN npm run build -w @catchme/server


FROM node:22-alpine
# tini runs as PID 1 so the hang watchdog's SIGKILL reaches node (PID 1 ignores it) and the
# container exits, letting the restart policy bring the server back.
RUN apk add --no-cache tini
WORKDIR /app
ENV NODE_ENV=production PORT=2567
COPY package.json package-lock.json ./
COPY packages/shared packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --omit=dev -w @catchme/server
COPY --from=build /app/packages/server/dist packages/server/dist
# Run as the image's unprivileged user, so a bug in node or a dependency is not root in the container.
USER node
EXPOSE 2567
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:2567/health || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "packages/server/dist/index.js"]
