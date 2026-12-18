# Segurança — Chegar na Palavra

## 1. Controles Implementados

- **Autenticação Administrativa:** `ADMIN_API_KEY` validada com `crypto.timingSafeEqual`; sessão emitida em cookie `HttpOnly; SameSite=Lax` (com flag `Secure` automática em `NODE_ENV=production`). Nenhuma credencial é armazenada em `localStorage`, `sessionStorage` ou URLs.
- **Isolamento de Rede:** PostgreSQL sem porta exposta no host em `docker-compose.prod.yml`; container `web` vinculado apenas a `127.0.0.1:8080` para uso atrás do Cloudflare Tunnel.
- **Usuários Não Privilegiados:** `apps/api/Dockerfile` usa usuário `node`; `apps/web/Dockerfile` usa `nginxinc/nginx-unprivileged`.
- **Headers HTTP:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **CORS Restrito:** controlado por `CORS_ALLOWED_ORIGINS` (em produção com Nginx proxy reverso, frontend e API operam na mesma origem).
- **Rate Limiting:** limite por IP de `120 req/min` na API geral e `20 req/min` em `/api/v1/admin/auth/login`, `/api/v1/admin/ai/curate-words` e `/api/v1/admin/ai/evaluate-challenge`.
- **Logs:** `req.headers.authorization`, `req.headers.cookie` e `req.headers["x-admin-key"]` são redigidos nos logs do Fastify.
- **IA Isolada:** `GEMINI_API_KEY` permanece exclusivamente no backend; a IA não altera `Word.status` nem participa das partidas.

---

## 2. Auditoria de Dependências

- `npm audit --omit=dev` reportou 4 vulnerabilidades `high` apenas em dependências transitórias da CLI `prisma` (`@prisma/config` → `deepmerge-ts`, `effect`), não presentes no runtime de requisições do Fastify ou do React.
