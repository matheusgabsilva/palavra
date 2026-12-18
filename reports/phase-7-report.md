# Relatório — Fase 7: Preparação para Produção e Deploy

**Data:** 18/12/2026  
**Status:** Concluída (infraestrutura Docker, migrações, segurança, backup/restauração validada em banco separado, testes e build aprovados; execução local dos containers Docker bloqueada por ausência de WSL/Docker neste host Windows)

---

## 1. Auditoria Inicial e Correções Realizadas

- **Migrações Prisma:** havia apenas `prisma db push` sem histórico em `prisma/migrations`; criada a migração inicial reproduzível `20261218000000_init` e validada sem perda de dados (`Database schema is up to date!`).
- **Docker:** não havia `apps/api/Dockerfile`, `apps/web/Dockerfile` nem `docker-compose.prod.yml`; criados com builds multi-stage e usuários não privilegiados.
- **Segurança:** adicionados headers HTTP de segurança, rate limiting nativo por IP, redação de headers sensíveis nos logs, flag `Secure` no cookie administrativo em produção, validação obrigatória de `DATABASE_URL` e `ADMIN_API_KEY` em `NODE_ENV=production`, e suporte a múltiplas origens em `CORS_ALLOWED_ORIGINS`.
- **Dependências (`npm audit --omit=dev`):** 4 vulnerabilidades `high` identificadas apenas em dependências transitórias da CLI `prisma` (`@prisma/config` → `deepmerge-ts`, `effect`), sem impacto no runtime da API Fastify ou do frontend React.

---

## 2. Arquitetura Docker Final (`infrastructure/docker-compose.prod.yml`)

- **`postgres` (`postgres:16-alpine`):** rede interna `chegar_internal`, sem portas expostas no host, volume persistente `postgres_data`, healthcheck `pg_isready`, rotação de logs (`10m x 5`).
- **`api` (`apps/api/Dockerfile`):** multi-stage `node:22-alpine`, usuário não privilegiado `node`, executa `prisma migrate deploy` na inicialização, healthcheck em `GET /health`.
- **`web` (`apps/web/Dockerfile` + `apps/web/nginx.conf`):** multi-stage `node:22-alpine` → `nginxinc/nginx-unprivileged:1.27-alpine`, proxy reverso `/api/` para `http://api:3333` (mesma origem), SPA fallback para `/admin`, healthcheck em `/healthz`, vinculado apenas a `127.0.0.1:8080`.

---

## 3. Arquivos Criados e Modificados

- `apps/api/Dockerfile` (novo), `apps/web/Dockerfile` (novo), `apps/web/nginx.conf` (novo), `.dockerignore` (novo)
- `infrastructure/docker-compose.prod.yml` (novo)
- `infrastructure/scripts/backup.sh` (novo), `infrastructure/scripts/restore.sh` (novo), `infrastructure/scripts/backup-and-verify.ps1` (novo)
- `apps/api/prisma/migrations/migration_lock.toml` (novo), `apps/api/prisma/migrations/20261218000000_init/migration.sql` (novo)
- `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/modules/ai/adminRoutes.ts`
- `.env.example`, `.gitignore`
- `docs/PRODUCTION.md` (novo), `docs/DEPLOYMENT.md` (atualizado), `docs/BACKUP_RESTORE.md` (novo), `docs/SECURITY.md` (novo)

---

## 4. Variáveis de Ambiente e Segurança

- Documentadas em `.env.example`: `NODE_ENV`, `PORT`, `API_PORT`, `API_HOST`, `CORS_ALLOWED_ORIGINS`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `ALLOW_IN_MEMORY_FALLBACK`, `ADMIN_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `AI_BATCH_SIZE`, `AI_MAX_CONCURRENCY`, `AI_MAX_RETRIES`.
- Em `NODE_ENV=production`, a API recusa iniciar sem `DATABASE_URL` e `ADMIN_API_KEY`, e trata `SIGINT`/`SIGTERM` com graceful shutdown.

---

## 5. Configuração PostgreSQL, Migrações, Backup e Teste de Restauração

- **Migrações:** `npx --workspace=apps/api prisma migrate resolve --applied 20261218000000_init` + `prisma migrate status` (`Database schema is up to date!`).
- **Teste real de backup e restauração (`infrastructure/scripts/backup-and-verify.ps1`):**
  - `pg_dump -Fc` gerou dump de **`4.975.950` bytes**.
  - Integridade validada com `pg_restore --list`.
  - Restaurado no banco separado `chegar_na_palavra_restore_test`: confirmados **`507.535` palavras (`Word`)**, **`7` curadorias (`WordCuration`)** e **`8` logs de auditoria (`AdminAuditLog`)**.
  - Banco temporário removido ao final; banco principal intacto.

---

## 6. Logs e Healthchecks

- `GET /health` valida `SELECT 1` no PostgreSQL (retorna `200 ok` ou `503 degraded`).
- Logs estruturados do Fastify com redação de `authorization`, `cookie` e `x-admin-key`.
- Rotação de logs Docker (`json-file`, `max-size: 10m`, `max-file: 5`).

---

## 7. Testes Executados e Resultados

### Testes Reais (PostgreSQL 15.12 + Navegador Real)
- **Backup & Restauração em banco separado:** aprovado (`507.535` palavras restauradas).
- **`npm --workspace=apps/api run test:pg`:** **3/3 passando**.
- **`npm run test:e2e` (Playwright Desktop e Mobile):** **6/6 passando (`16.9s`)**.

### Testes Unitários / Contrato (Memória e Mocks)
- **`@chegar/game-engine`:** **16/16 passando**.
- **`@chegar/api`:** **19/19 passando**.
- **`npm run build`:** aprovado (`vite built in 2.30s`).

### Testes em Docker Compose Local (Não Executados)
- **Não executados** neste host Windows porque o Docker/WSL retorna `Wsl/Service/WSL_E_DISTRO_NOT_FOUND`. Nenhuma execução Docker foi simulada.

---

## 8. Pendências e Procedimento para Futuro Deploy na VPS

1. Provisionar VPS Ubuntu 22.04/24.04 LTS com Docker Engine, Docker Compose v2 e `cloudflared`.
2. Clonar o repositório, copiar `.env.example` para `.env` e preencher credenciais fortes (`POSTGRES_PASSWORD`, `ADMIN_API_KEY`, `CORS_ALLOWED_ORIGINS`, `GEMINI_API_KEY`).
3. Executar `docker compose -f infrastructure/docker-compose.prod.yml --env-file .env up -d --build`.
4. Executar a carga inicial do dicionário (`docker exec -it chegar-api-prod node apps/api/dist/modules/dictionary/cli.js`).
5. Configurar `cloudflared` apontando o domínio HTTPS para `http://127.0.0.1:8080` e agendar `infrastructure/scripts/backup.sh` no `cron`.
