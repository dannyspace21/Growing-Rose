# syntax=docker/dockerfile:1
# Growing Rose: backend API + web app in one image. Multi-arch (amd64 and arm64).

# ---- build and test ----
FROM node:22.23.5-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/cycle-engine/package.json packages/cycle-engine/
COPY server/package.json server/
COPY web/package.json web/
# Optional build secret "build_ca": a CA bundle for builds behind a TLS-inspecting proxy.
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -f /run/secrets/build_ca ]; then export npm_config_cafile=/run/secrets/build_ca NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi \
 && npm ci --no-audit --no-fund
COPY packages packages
COPY spec spec
COPY server server
COPY web web
# By default the image is only built if the calculation and security tests pass.
# Home-NAS builds can skip them (RUN_TESTS=0) to build faster; CI always runs them.
ARG RUN_TESTS=1
RUN if [ "$RUN_TESTS" = "1" ]; then npm test; fi && npm run build

# Runtime needs only the bundled server, the built web app, and the native SQLite driver.
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -f /run/secrets/build_ca ]; then export npm_config_cafile=/run/secrets/build_ca NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi \
 && mkdir -p /out/server /out/web \
 && cp -r server/dist /out/server/dist \
 && cp -r web/dist /out/web/dist \
 && BSQ=$(node -p "require('/src/node_modules/better-sqlite3/package.json').version") \
 && printf '{"name":"growing-rose-runtime","private":true,"type":"module","dependencies":{"better-sqlite3":"%s"}}\n' "$BSQ" > /out/package.json \
 && cd /out && npm install --omit=dev --no-audit --no-fund

# ---- runtime ----
FROM node:22.23.5-bookworm-slim
ENV NODE_ENV=production \
    DATA_DIR=/data \
    BACKUP_DIR=/backups \
    PORT=8080
WORKDIR /app
COPY --from=build /out /app
RUN mkdir -p /data /backups /keys /updates && chown node:node /data /backups /keys /updates && chmod 700 /keys
USER node
EXPOSE 8080
VOLUME ["/data", "/backups", "/keys", "/updates"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/dist/index.js"]
