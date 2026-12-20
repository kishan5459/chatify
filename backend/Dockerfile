# syntax=docker/dockerfile:1

# ---------- Stage 1: install production dependencies ----------
# Full image with npm. Nothing from this stage except node_modules reaches the final image.
FROM node:22-alpine AS deps
ENV NODE_ENV=production
WORKDIR /app

# Copy only the package files first so Docker caches this layer until dependencies change
COPY package.json package-lock.json ./
# npm ci = exact versions from the lock file.
# --omit=dev = no test or build tools. --ignore-scripts = no package may run code at install time.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

# Folder the app may write to (only used by the "local" storage driver).
# Distroless has no shell, so it is created here and copied across.
RUN mkdir -p /app/uploads

# ---------- Stage 2: minimal runtime image ----------
# Distroless: no shell, no package manager, no curl. Much less for an attacker to use.
# The "nonroot" variant uses user 65532 (not root). We set the numeric ID explicitly below.
FROM gcr.io/distroless/nodejs22-debian13:nonroot

LABEL org.opencontainers.image.title="chatify-backend" \
      org.opencontainers.image.source="https://github.com/kishan5459/chatify"

ENV NODE_ENV=production
WORKDIR /app

COPY --from=deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=deps --chown=65532:65532 /app/uploads ./uploads
COPY --chown=65532:65532 package.json ./
COPY --chown=65532:65532 src ./src

USER 65532:65532
EXPOSE 3000

# Exec form (no shell exists in this image). Node 22 has fetch built in, so no curl is needed.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# The image entrypoint is already "node", so only the script path is given
CMD ["src/server.js"]
