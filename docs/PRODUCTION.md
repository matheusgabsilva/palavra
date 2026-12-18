# Guia de Produção — Chegar na Palavra

## 1. Arquitetura de Produção (`infrastructure/docker-compose.prod.yml`)

- **`postgres` (`postgres:16-alpine`):** banco PostgreSQL isolado na rede interna `chegar_internal`, sem portas expostas no host, com volume persistente `postgres_data`.
- **`api` (`apps/api/Dockerfile`):** imagem multi-stage `node:22-alpine` executando como usuário não privilegiado `node`. Roda `prisma migrate deploy` na inicialização e inicia `node apps/api/dist/server.js`.
- **`web` (`apps/web/Dockerfile`):** imagem multi-stage com `nginxinc/nginx-unprivileged:1.27-alpine` servindo o build estático do Vite e atuando como proxy reverso `/api/` para `http://api:3333` (mesma origem).

---

## 2. Variáveis de Ambiente Obrigatórias em Produção

Configurar em `.env` na raiz (nunca versionar):

- `NODE_ENV=production`
- `POSTGRES_USER=chegar`
- `POSTGRES_PASSWORD=<senha-forte>`
- `POSTGRES_DB=chegar_na_palavra`
- `CORS_ALLOWED_ORIGINS=https://seu-dominio.com`
- `ADMIN_API_KEY=<chave-forte>`
- `GEMINI_API_KEY=<chave-gemini>` *(opcional; o jogo funciona sem ela)*
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `ALLOW_IN_MEMORY_FALLBACK=false`
- `WEB_PORT=8080` *(exposta apenas em `127.0.0.1:8080` para o Cloudflare Tunnel)*

---

## 3. Saúde, Logs e Encerramento

- **Healthcheck da API:** `GET /health` executa `SELECT 1` no PostgreSQL (retorna `200` ou `503 degraded`).
- **Healthcheck do Web:** `GET /healthz` no Nginx.
- **Logs Docker:** driver `json-file` com rotação (`max-size: 10m`, `max-file: 5`). Headers `authorization`, `cookie` e `x-admin-key` são redigidos dos logs do Fastify.
- **Graceful shutdown:** a API trata `SIGINT` e `SIGTERM`, encerrando conexões HTTP e desconectando o Prisma ordenadamente.
