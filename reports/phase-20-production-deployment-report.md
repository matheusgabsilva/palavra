# Relatório — Fase 20: Publicação do Multiplayer por Séries em Produção

**Projeto:** Chegar na Palavra (`D:\Palavras` → `/opt/chegar-na-palavra`)  
**Domínio Público:** `https://palavra.matheusgabsilva.digital`  
**Repositório:** `https://github.com/matheusgabsilva/palavra` (branch `main`)  
**Horário de Início:** 2026-12-21T15:32:28-03:00  
**Horário de Conclusão:** 2026-12-21T15:47:00-03:00  
**Parecer Final:** **APROVADO**

---

## 1. Auditoria Local Pré-Publicação

- Branch `main` verificada em `D:\Palavras`, contendo exclusivamente as entregas aprovadas das Fases 18A, 18B e 19 (29 arquivos alterados/criados).
- Confirmada ausência de `.env`, tokens, backups ou artefatos locais sensíveis no stage do Git.
- Revisada a migration `apps/api/prisma/migrations/20261221040000_add_multiplayer_series/migration.sql`: 100% aditiva e não destrutiva (`ALTER TABLE ... ADD COLUMN`, `CREATE TABLE`, índices únicos parciais e foreign keys).

---

## 2. Testes Executados Antes da Publicação

- `npm test`:
  - `@chegar/game-engine`: **20/20 aprovados** (6 suítes).
  - `@chegar/api`: **32/32 aprovados** (11 suítes com PostgreSQL real + HTTP/SSE).
- `npm run build`: build completo dos 3 workspaces (`game-engine`, `api`, `web`) aprovado sem erros.
- `npx playwright test`: **16/16 aprovados** (8 Desktop + 8 Mobile).

---

## 3. Hash do Commit Publicado

- **Commit publicado em `origin/main`:** `97e7c5d3b0e7b1fca54f9049f135f5254bdd5023` (`97e7c5d`)
- Mensagem: `feat: fases 18a, 18b e 19 - identidade visual, multiplayer por series e homologacao`
- Conferência local vs remoto: `git rev-parse HEAD` e `git ls-remote origin refs/heads/main` idênticos (`97e7c5d3b0e7b1fca54f9049f135f5254bdd5023`).

---

## 4. Estado Anterior da VPS01

- **Commit ativo antes do deploy:** `532ac736bd72f6f4e54dec2252fd5514195501c7` (`532ac73`).
- **Disco disponível:** 70 GB livres em `/` (27% em uso de 99 GB).
- **Memória:** 5919 MB totais (3416 MB disponíveis).
- **Containers:** `cnp-web`, `cnp-api`, `cnp-postgres` saudáveis (`healthy`).
- **Migrations anteriores aplicadas:** 5 (`init`, `add_word_familiarity_tier`, `add_player_identity`, `add_multiplayer_rooms`, `add_multiplayer_turns`).
- **Contagens pré-deploy em `cnp-postgres`:** `Word = 507.535`, `Game = 22`, `Player = 2`, `Room = 1`.

---

## 5. Backup Criado e Localização

- **Diretório:** `/opt/chegar-na-palavra/backups/2026-12-21_1536/`
- **Arquivos gerados:**
  - `cnp_pre_f20.dump` (`4,8 MB`, formato custom `pg_dump -Fc`) — validado com `pg_restore --list` (**125 entradas TOC**).
  - `.env.bak`
  - `docker-compose.vps01.yml.bak`
  - `commit.txt` (`532ac736bd72f6f4e54dec2252fd5514195501c7`)

---

## 6. Migration Aplicada

- Aplicada via `docker compose --env-file .env -f infrastructure/docker-compose.vps01.yml run --rm --no-deps api npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma`:
  - `20261221040000_add_multiplayer_series` aplicada com sucesso.
- **Total em `_prisma_migrations`:** 6 migrations.
- **Contagens pós-migration e pós-homologação:** `Word = 507.535`, `Game = 22`, `Player = 2`, `Room = 1` (100% preservadas).

---

## 7. Containers Atualizados

- Reconstruídas e atualizadas **apenas** as imagens e containers `cnp-api` e `cnp-web` (`build api web` + `up -d --no-deps api web`).
- `cnp-postgres` permaneceu em execução contínua (`Up 2 days (healthy)`), preservando integralmente o volume `cnp-postgres-data`.
- `cnp-api` e `cnp-web` reportaram status `healthy`.
- Logs de `cnp-api` verificados (`NO_CRITICAL_ERRORS`).

---

## 8. Resultado dos Testes em Produção

- **Verificações HTTP públicas (`https://palavra.matheusgabsilva.digital`):**
  - `GET /`: `HTTP 200`.
  - `GET /api/v1/difficulties`: `HTTP 200`.
- **Homologação Real com Dois Navegadores Independentes (Desktop 1280x800 + Mobile 390x844):**
  - Criação de sala (`2AFLJ`) com formato **Melhor de 3 (`best_of_3`)**.
  - Entrada do segundo jogador por código, exibição simultânea no lobby.
  - Execução completa de **3 rodadas** até definição do campeão, incluindo:
    - Atualização em tempo real via SSE (HTTPS + Cloudflare Tunnel + Nginx).
    - Reload da página no meio da Rodada 1 com recuperação integral do estado.
    - Transição automática para Rodada 2 e Rodada 3 sem sair da sala.
    - Exibição do histórico das rodadas e início de **Nova série** na mesma sala (`PROD_SERIES_OK rounds=3`).
  - Dados temporários do teste (`2AFLJ`, `ProdTest_HostA`, `ProdTest_GuestB`) removidos ao final sem afetar registros reais.

---

## 9. Verificação dos Serviços Preexistentes

Todos os serviços preexistentes na VPS01 permaneceram intactos e saudáveis:
- `evolution-api`: `Up 6 days (healthy)`
- `n8n-postgres`: `Up 10 days (healthy)`
- `n8n`: `Up 10 days (healthy)`
- `ic-nginx-6FAE`: `Up 12 days (healthy)`
- Serviços systemd `docker`, `tailscaled` e `cloudflared`: `active`.

---

## 10. Eventuais Problemas e Correções

- **Interpolação de `.env` no `docker compose`:** Como o arquivo Compose está em `infrastructure/docker-compose.vps01.yml` e o `.env` na raiz `/opt/chegar-na-palavra/.env`, foi necessário informar explicitamente `--env-file .env`.
- **Caminho do schema no `prisma migrate deploy`:** Dentro do container `api`, o schema está em `apps/api/prisma/schema.prisma`, resolvido passando `--schema=apps/api/prisma/schema.prisma`.

---

## 11. Procedimento de Rollback

Caso seja necessário reverter a aplicação para a versão anterior (`532ac736bd72f6f4e54dec2252fd5514195501c7`):

1. **Rollback de aplicação (sem perda de dados novos):**
   ```bash
   cd /opt/chegar-na-palavra
   git checkout 532ac736bd72f6f4e54dec2252fd5514195501c7
   docker compose --env-file .env -f infrastructure/docker-compose.vps01.yml build api web
   docker compose --env-file .env -f infrastructure/docker-compose.vps01.yml up -d --no-deps api web
   ```
2. **Restauração de banco (somente se estritamente necessária, ciente de que descarta dados posteriores ao backup):**
   ```bash
   docker exec -i cnp-postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < /opt/chegar-na-palavra/backups/2026-12-21_1536/cnp_pre_f20.dump
   ```

---

## 12. Horários

- **Início:** 2026-12-21T15:32:28-03:00
- **Conclusão:** 2026-12-21T15:47:00-03:00

---

## 13. Parecer Final

**APROVADO** — O Multiplayer por Séries (Best of 3, Best of 5 e Best of 7) e a identidade visual da Fase 18A foram publicados com sucesso em `https://palavra.matheusgabsilva.digital`, com backup validado, migration aplicada sem perda de dados, serviços externos preservados e validação real em produção com dois navegadores independentes.
