# Plano de Release — Chegar na Palavra (Fases 8 a 15 → VPS01)

**Projeto:** Chegar na Palavra  
**Diretório na VPS01:** `/opt/chegar-na-palavra`  
**Containers:** `cnp-web`, `cnp-api`, `cnp-postgres` (rede isolada `cnp-network`, volume `cnp-postgres-data`)  
**Domínio público:** `https://palavra.matheusgabsilva.digital` (porta local `8081` na VPS01)

> **Regra de isolamento:** Não alterar Evolution API, n8n, PostgreSQL do n8n, Nginx global, Headscale, Tailscale, Hermes, Cloudflare Tunnel, firewall ou DNS.

---

## Sequência Obrigatória de Atualização (17 Etapas)

1. **Verificação de pré-requisitos:** confirmar espaço em disco (`df -h`), saúde do Docker (`docker ps`) e estado dos 3 containers `cnp-*`.
2. **Confirmação da versão atual:**
   ```bash
   cd /opt/chegar-na-palavra
   git rev-parse HEAD
   docker inspect --format='{{.Image}}' cnp-api cnp-web
   ```
   Registrar o commit e os IDs das imagens atuais para eventual rollback.
3. **Backup integral (obrigatório antes de qualquer alteração):**
   ```bash
   mkdir -p /opt/chegar-na-palavra/backups/$(date +%F_%H%M)
   BACKUP_DIR=/opt/chegar-na-palavra/backups/$(date +%F_%H%M)
   docker exec cnp-postgres pg_dump -U chegar -d chegar_na_palavra -Fc -f /tmp/cnp_pre_release.dump
   docker cp cnp-postgres:/tmp/cnp_pre_release.dump "$BACKUP_DIR/cnp_pre_release.dump"
   docker exec cnp-postgres rm -f /tmp/cnp_pre_release.dump
   cp .env "$BACKUP_DIR/.env.bak"
   cp docker-compose.vps01.yml "$BACKUP_DIR/docker-compose.vps01.yml.bak" 2>/dev/null || true
   ```
4. **Validação do backup:**
   ```bash
   pg_restore --list "$BACKUP_DIR/cnp_pre_release.dump" | head -n 30
   ls -lh "$BACKUP_DIR"
   ```
   Prosseguir **somente** se o `.dump` listar as tabelas e tiver tamanho consistente (> 10 MB devido às 507.535 palavras).
5. **Publicação do código no GitHub (etapa posterior autorizada):** realizar `commit` e `push` no repositório local autorizado.
6. **Atualização do código na VPS:**
   ```bash
   cd /opt/chegar-na-palavra
   git fetch origin && git checkout main && git pull origin main
   ```
   Verificar se `docker-compose.vps01.yml` referencia `cnp-api:3333` ou `api:3333` no `nginx.conf` e manter consistência com o compose da VPS.
7. **Build das imagens (sem derrubar containers em execução):**
   ```bash
   docker compose -f docker-compose.vps01.yml --env-file .env build api web
   ```
8. **Aplicação das migrations (sem `prisma db push`):**
   - A imagem `cnp-api` executa `npx --workspace=apps/api prisma migrate deploy` no entrypoint, ou pode ser executado explicitamente antes da troca:
   ```bash
   docker compose -f docker-compose.vps01.yml --env-file .env run --rm api npx --workspace=apps/api prisma migrate deploy
   ```
9. **Atualização dos containers (recriação apenas de `api` e `web`; `cnp-postgres` permanece ativo):**
   ```bash
   docker compose -f docker-compose.vps01.yml --env-file .env up -d --no-deps api web
   ```
10. **Healthchecks:**
    ```bash
    docker compose -f docker-compose.vps01.yml ps
    curl -fsS http://127.0.0.1:8081/healthz
    curl -fsS http://127.0.0.1:8081/api/v1/difficulties
    ```
11. **Testes de API:** validar `/health` (`database: "connected"`, `graphWords >= 85000`), criação/validação de desafio personalizado e registro/perfil de jogador.
12. **Testes do frontend:** acessar o jogo individual, verificar tutorial, modo personalizado e tema escuro.
13. **Testes administrativos:** acessar `/admin`, autenticar com `ADMIN_API_KEY` e verificar contagens preservadas de `Word`, `WordCuration` e `AdminAuditLog`.
14. **Testes multiplayer:** abrir 2 navegadores/abas anônimas, criar sala, entrar por código/link, iniciar partida, alternar 2 jogadas via SSE e validar conclusão.
15. **Verificação de logs:**
    ```bash
    docker compose -f docker-compose.vps01.yml logs --tail=100 api web
    ```
    Confirmar ausência de stack traces, erros 500 ou vazamento de tokens.
16. **Validação do domínio público:** testar `https://palavra.matheusgabsilva.digital` via Cloudflare Tunnel (HTTPS, SPA `/room/:code`, SSE em tempo real sem buffering).
17. **Aceitação final:** confirmar contagens de banco intactas e registrar conclusão do release.
