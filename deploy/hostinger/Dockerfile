# The Commander servers: the Live room server (api/ws.js behind
# server/live-server.js, the default command) and the account service
# (api/account.js behind server/account-server.js).
# Build from the repository root:
#   docker build -f deploy/hostinger/Dockerfile -t commander-live .
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Dependencies first, so a change to the server alone reuses this layer.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY logic.js ./
COPY api/ws.js api/account.js ./api/
COPY server ./server
# The rules engine, for tables the server plays itself (LIVE_MAX_TABLES).
COPY src ./src
COPY scripts/source-audit.mjs ./scripts/
# The schema migration, the outside checks and account housekeeping.
COPY scripts/migrate-postgres.mjs scripts/live-smoke.mjs scripts/account-smoke.mjs scripts/account-admin.mjs ./scripts/

# Neither server writes to its own disk or needs root.
USER node
ENV PORT=8787 HOST=0.0.0.0
EXPOSE 8787

# Healthy means the server answers and reaches its room storage.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/ws').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "server/live-server.js"]
