# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/game-engine/package.json ./packages/game-engine/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=packages/game-engine --workspace=apps/api --include-workspace-root=false

COPY packages/game-engine ./packages/game-engine
COPY apps/api ./apps/api

RUN npx --workspace=apps/api prisma generate \
  && npm --workspace=packages/game-engine run build \
  && npm --workspace=apps/api run build

# Stage 2: Production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/game-engine/package.json ./packages/game-engine/
COPY apps/api/package.json ./apps/api/

RUN npm ci --omit=dev --workspace=packages/game-engine --workspace=apps/api --include-workspace-root=false \
  && npm cache clean --force

COPY --from=builder /app/packages/game-engine/dist ./packages/game-engine/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY dictionary/processed ./dictionary/processed
COPY dictionary/config ./dictionary/config
COPY dictionary/source/frequency-words ./dictionary/source/frequency-words

RUN chown -R node:node /app
USER node

EXPOSE 3333

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3333/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "npx --workspace=apps/api prisma migrate deploy && node apps/api/dist/server.js"]
