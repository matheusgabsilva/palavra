# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json ./
COPY packages/game-engine/package.json ./packages/game-engine/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=packages/game-engine --workspace=apps/web --include-workspace-root=false

COPY packages/game-engine ./packages/game-engine
COPY apps/web ./apps/web

RUN npm --workspace=packages/game-engine run build \
  && npm --workspace=apps/web run build

# Stage 2: Production Nginx (usuário não privilegiado)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1 || exit 1
