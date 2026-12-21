# Plano de Rollback — Chegar na Palavra

Este plano distingue **rollback da aplicação** (reversão de código/imagens sem perda de dados novos) de **restauração do banco de dados** (último recurso apenas em corrupção comprovada).

> **Regra crítica:** Nunca restaurar um backup completo indiscriminadamente se já houver partidas ou registros legítimos criados após o release, a menos que exista corrupção estrutural irreversível.

---

## 1. Falha no Build das Imagens (`docker compose build`)
- **Impacto:** Zero (os containers antigos continuam no ar).
- **Ação:**
  ```bash
  cd /opt/chegar-na-palavra
  git checkout <COMMIT_ANTERIOR>
  ```
  Corrigir o problema localmente antes de tentar novo build.

---

## 2. Falha nas Migrations (`prisma migrate deploy`)
- **Impacto:** Containers novos não sobem; banco permanece na última migration bem-sucedida (o Prisma envolve cada migration em transação no PostgreSQL).
- **Ação:**
  1. Inspecionar `docker compose -f docker-compose.vps01.yml logs api` e `prisma migrate status`.
  2. Não executar `prisma db push` nem apagar tabelas.
  3. Se a migration falhou antes de aplicar, manter imagens anteriores e investigar o log do PostgreSQL.
  4. Como as 4 migrations das Fases 9–14 são **100% aditivas** (`ADD COLUMN` nullable e `CREATE TABLE` de tabelas novas), as tabelas anteriores (`Word`, `WordCuration`, `Challenge`, `Game`, `GameMove`, `AdminAuditLog`) permanecem íntegras para a versão anterior.

---

## 3. API Não Inicializando (`cnp-api` unhealthy)
- **Ação:**
  ```bash
  docker compose -f docker-compose.vps01.yml logs --tail=150 api
  cd /opt/chegar-na-palavra
  git checkout <COMMIT_ANTERIOR>
  docker compose -f docker-compose.vps01.yml --env-file .env up -d --build --no-deps api web
  ```
  *(Ou restaurar diretamente a tag/ID da imagem Docker anterior via `docker tag` se salva antes do build.)*

---

## 4. Frontend Indisponível (`cnp-web` unhealthy ou erro Nginx)
- **Ação:** Verificar `docker compose logs web` (ex.: sintaxe do `nginx.conf` ou nome do upstream `api` vs `cnp-api`). Reverter apenas o serviço `web` ou voltar ao commit anterior e recriar `web`.

---

## 5. Falha de Conexão com PostgreSQL
- **Ação:**
  1. Verificar saúde de `cnp-postgres`: `docker exec cnp-postgres pg_isready -U chegar -d chegar_na_palavra`.
  2. Conferir `DATABASE_URL` no `.env` e rede `cnp-network` (`docker network inspect cnp-network`).
  3. Não recriar o volume `cnp-postgres-data`.

---

## 6. Problemas no Multiplayer Pós-Release (Jogo Individual Saudável)
- **Ação:** Como o modo multiplayer é isolado em `Player`, `Room`, `RoomPlayer`, `MultiplayerGame` e `RoomMove`, um bug no multiplayer **não** exige restaurar o banco inteiro.
- **Mitigação:** Reverter `api` e `web` para `<COMMIT_ANTERIOR>` (a presença das tabelas novas no banco não afeta a versão da Fase 7) e corrigir em ambiente local antes de republicar.

---

## 7. Corrupção ou Inconsistência Grave de Dados (Último Recurso)
- **Ação (somente com confirmação explícita):**
  1. Parar `cnp-api` e `cnp-web` para cessar escritas:
     ```bash
     docker compose -f docker-compose.vps01.yml stop api web
     ```
  2. Restaurar o dump validado pré-release:
     ```bash
     docker cp "$BACKUP_DIR/cnp_pre_release.dump" cnp-postgres:/tmp/cnp_pre_release.dump
     docker exec cnp-postgres pg_restore -U chegar -d chegar_na_palavra --clean --if-exists /tmp/cnp_pre_release.dump
     docker exec cnp-postgres rm -f /tmp/cnp_pre_release.dump
     ```
  3. Voltar o código para `<COMMIT_ANTERIOR>` e subir `api` e `web`.
