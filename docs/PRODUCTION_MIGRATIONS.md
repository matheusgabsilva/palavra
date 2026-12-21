# Auditoria e Plano de Migrations em Produção — Chegar na Palavra

**Versão atual em produção:** Fase 7 (`20261218000000_init`)  
**Versão alvo:** Fase 15 (4 migrations adicionais pendentes)

---

## 1. Sequência Esperada em `_prisma_migrations`

1. `20261218000000_init` *(já aplicada em produção)*
2. `20261221000000_add_word_familiarity_tier` *(Fase 9)*
3. `20261221010000_add_player_identity` *(Fase 12)*
4. `20261221020000_add_multiplayer_rooms` *(Fase 13)*
5. `20261221030000_add_multiplayer_turns` *(Fase 14)*

> **Proibido em produção:** Nunca usar `prisma db push` em substituição ao `prisma migrate deploy`.

---

## 2. Análise Detalhada de Cada Migration Pendente

| Migration | Operações SQL | Impacto em Dados Existentes | Reversibilidade |
|---|---|---|---|
| `20261221000000_add_word_familiarity_tier` | `ALTER TABLE "Word" ADD COLUMN "familiarityTier" TEXT;` + `CREATE INDEX "Word_familiarityTier_length_idx"` | **Zero perda:** coluna `NULL` por padrão; preserva integralmente os 507.535+ registros de `Word`. Índice pode levar poucos segundos em 507k linhas. | Aditiva; compatível com código da Fase 7 |
| `20261221010000_add_player_identity` | `CREATE TABLE "Player"` + `UNIQUE INDEX "Player_tokenHash_key"` + `INDEX "Player_lastSeenAt_idx"` | **Zero impacto:** tabela nova sem FK obrigatória para tabelas antigas. | Aditiva; `DROP TABLE "Player"` se nunca usada |
| `20261221020000_add_multiplayer_rooms` | `CREATE TABLE "Room"`, `CREATE TABLE "RoomPlayer"` + FKs para `Player` e `Room` (`ON DELETE CASCADE` em `RoomPlayer -> Room`) | **Zero impacto:** tabelas novas, sem alteração nas tabelas de jogo individual. | Aditiva |
| `20261221030000_add_multiplayer_turns` | `CREATE TABLE "MultiplayerGame"`, `CREATE TABLE "RoomMove"` + FKs + `UNIQUE("gameId","turnVersion")` e `UNIQUE("gameId","moveNumber")` | **Zero impacto:** tabelas novas; partidas individuais (`Game`, `Challenge`, `GameMove`) permanecem intocadas. | Aditiva |

---

## 3. Verificações Pré e Pós-Migration na VPS01

### Antes (`cnp-postgres` ativo)
```bash
docker exec cnp-api npx --workspace=apps/api prisma migrate status
docker exec cnp-postgres psql -U chegar -d chegar_na_palavra -c "
  SELECT
    (SELECT count(*) FROM \"Word\") AS words,
    (SELECT count(*) FROM \"Word\" WHERE status = 'approved') AS approved_words,
    (SELECT count(*) FROM \"Word\" WHERE status = 'blocked') AS blocked_words,
    (SELECT count(*) FROM \"WordCuration\") AS curations,
    (SELECT count(*) FROM \"AdminAuditLog\") AS audit_logs,
    (SELECT count(*) FROM \"Game\") AS solo_games;
"
```

### Aplicação Incremental
```bash
docker compose -f docker-compose.vps01.yml --env-file .env run --rm api npx --workspace=apps/api prisma migrate deploy
```

### Depois
- Repetir a query de contagens acima e confirmar que `words`, `approved_words`, `blocked_words`, `curations`, `audit_logs` e `solo_games` são **idênticos** ao pré-migration.
- Confirmar `prisma migrate status` exibindo `Database schema is up to date!` com as 5 migrations listadas.
