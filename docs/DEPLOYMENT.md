# Implantação (Deployment) — VPS Ubuntu LTS

## 1. Pré-requisitos na VPS (Ubuntu 22.04 / 24.04 LTS)

- Docker Engine e Docker Compose v2 (`docker compose version`).
- `cloudflared` (Cloudflare Tunnel) apontando o domínio HTTPS para `http://127.0.0.1:8080`.
- Repositório clonado e `.env` configurado a partir de `.env.example`.

---

## 2. Instalação e Inicialização

```bash
# 1. Configurar variáveis de ambiente
cp .env.example .env
nano .env

# 2. Subir os containers de produção
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env up -d --build

# 3. Verificar saúde dos serviços
docker compose -f infrastructure/docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:8080/api/v1/difficulties
```

---

## 3. Carga Inicial do Dicionário

```bash
# Baixar fontes (se ainda não estiverem em dictionary/source) e importar no PostgreSQL
docker exec -it chegar-api-prod node apps/api/dist/modules/dictionary/cli.js
```

---

## 4. Atualização e Migrações

```bash
git pull origin main
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env up -d --build
# A API executa automaticamente `npx --workspace=apps/api prisma migrate deploy` antes de subir.
```

---

## 5. Diagnóstico e Recuperação

```bash
# Logs recentes
docker compose -f infrastructure/docker-compose.prod.yml logs --tail=100 api
docker compose -f infrastructure/docker-compose.prod.yml logs --tail=100 postgres

# Verificar migrações aplicadas
docker exec chegar-api-prod npx --workspace=apps/api prisma migrate status
```
