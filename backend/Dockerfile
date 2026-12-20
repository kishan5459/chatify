# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f backend/Dockerfile .

# Stage 1: build the React app
FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
RUN npm run build

# Stage 2: backend production dependencies (only node_modules is copied forward)
FROM node:22-alpine AS deps
ENV NODE_ENV=production
WORKDIR /app

# Package files first, so this layer is cached until dependencies change
COPY backend/package.json backend/package-lock.json ./
# Exact lockfile versions, no dev tools, no install scripts
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

# Writable upload folder for the local storage driver (distroless has no shell to create it)
RUN mkdir -p /app/uploads

# Stage 3: distroless runtime (no shell or package manager, non-root)
FROM gcr.io/distroless/nodejs22-debian13:nonroot

LABEL org.opencontainers.image.title="chatify" \
      org.opencontainers.image.source="https://github.com/kishan5459/chatify"

ENV NODE_ENV=production \
    SERVE_FRONTEND=true \
    FRONTEND_DIST=/app/public
WORKDIR /app

COPY --from=deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=deps --chown=65532:65532 /app/uploads ./uploads
COPY --chown=65532:65532 backend/package.json ./
COPY --chown=65532:65532 backend/src ./src
COPY --from=frontend --chown=65532:65532 /build/dist ./public

USER 65532:65532
EXPOSE 3000

# Exec form: there is no shell, and Node's built-in fetch replaces curl
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# The entrypoint is already node
CMD ["src/server.js"]
