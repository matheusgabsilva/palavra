# Relatório — Fase 16: Preparação para Release e Atualização da Produção

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Resultado Final:** **APROVADO** (pronto para etapa posterior autorizada de publicação, sem execução de commit, push, SSH ou deploy nesta fase).

---

## 1. Resumo da Auditoria

Foi realizada auditoria integral do monorepo (`packages/game-engine`, `apps/api`, `apps/web`, `dictionary`, `infrastructure`) comparando a base publicada em produção (**Fase 7**, commit `2f0485d`) com o estado local consolidado (**Fases 8 a 15**):

- **Qualidade Lexical e Balanceamento (Fases 9–10):** corpus `pt_br_50k.txt` (`hermitdave/FrequencyWords`), classificação `common | familiar | uncommon | rare`, curadoria em camadas no `ChallengeGenerator`, `qualityScore` e modo personalizado (`/api/v1/challenges/validate-custom`).
- **UX/UI (Fase 11):** correção de tema escuro no Tailwind v4, contraste dos inputs, tutorial em 6 etapas e áudio via Web Audio API.
- **Identidade e Multiplayer (Fases 12–15):** `Player` com hash SHA-256, `Room` e `RoomPlayer` com lock `FOR UPDATE`, convite por link + QR Code local, `MultiplayerGame` e `RoomMove` por turnos com `turnVersion`, SSE em tempo real, pausa automática, timeout de `60s` e recuperação pós-restart.

---

## 2. Diferenças e Correções Realizadas na Fase 16

Durante a auditoria de containers e Nginx, **2 incompatibilidades críticas de produção** foram detectadas e corrigidas:

1. **`apps/api/Dockerfile` (ausência do corpus de frequência):**
   - *Problema:* o estágio `runner` copiava `dictionary/processed` e `dictionary/config`, mas omitia `dictionary/source/frequency-words`. Sem `pt_br_50k.txt`, a classificação lexical das Fases 9 e 10 ficaria inativa em produção.
   - *Correção:* adicionado `COPY dictionary/source/frequency-words ./dictionary/source/frequency-words` em `apps/api/Dockerfile`.
2. **`apps/web/nginx.conf` (buffering SSE):**
   - *Problema:* o proxy `/api/` usava `proxy_buffering on` (padrão Nginx) e `proxy_read_timeout 60s`, o que atrasaria ou interromperia eventos SSE de salas e partidas em tempo real.
   - *Correção:* adicionado bloco `location ~ ^/api/v1/(rooms|games)/[^/]+/events$` com `proxy_buffering off`, `proxy_cache off`, `chunked_transfer_encoding on`, `Connection ""` e `proxy_read_timeout 3600s`.

---

## 3. Auditoria das Migrations

Sequência completa validada via `prisma validate` e `prisma migrate status`:
1. `20261218000000_init` *(em produção)*
2. `20261221000000_add_word_familiarity_tier` *(aditiva: coluna nullable `familiarityTier` + índice em `Word`)*
3. `20261221010000_add_player_identity` *(aditiva: tabela `Player`)*
4. `20261221020000_add_multiplayer_rooms` *(aditiva: `Room` e `RoomPlayer`)*
5. `20261221030000_add_multiplayer_turns` *(aditiva: `MultiplayerGame` e `RoomMove`)*

Nenhuma migration apaga ou altera registros existentes de `Word`, `WordCuration`, `AdminAuditLog` ou `Game`. Detalhes completos em `docs/PRODUCTION_MIGRATIONS.md`.

---

## 4. Variáveis de Ambiente e Segurança

| Variável | Obrigatória | Uso |
|---|---|---|
| `NODE_ENV` | Sim (`production`) | Ativa validações estritas de boot |
| `DATABASE_URL` | Sim | Conexão PostgreSQL (`cnp-postgres`) |
| `ADMIN_API_KEY` | Sim | Autenticação do painel `/admin` |
| `CORS_ALLOWED_ORIGINS` | Sim | Origem pública (`https://palavra.matheusgabsilva.digital`) |
| `ALLOW_IN_MEMORY_FALLBACK` | Sim (`false`) | Impede fallback silencioso em produção |
| `GEMINI_API_KEY` | Não (opcional) | Apenas curadoria IA no `/admin`; **multiplayer e jogo funcionam 100% sem ela** |
| `VITE_API_URL` | Build (`""`) | Mesma origem via proxy Nginx |

- **Auditoria de dependências (`npm audit --omit=dev`):** `4` alertas *high* em dependências transitivas da CLI do `prisma` (`deepmerge-ts` e `effect` via `@prisma/config`), sem exposição no runtime de requisições HTTP da API.

---

## 5. Resultados dos Testes Locais (Pós-Correções)

- **`npm test`:** `@chegar/game-engine` **20/20** aprovados; `@chegar/api` **28/28** aprovados (PostgreSQL real `localhost:5432`).
- **`apps/api/tests/stability.phase15.test.ts`:** **2/2** aprovados (concorrência, pausa/retomada, timeout de `60.000ms`, carga com 8 jogadores e reinicialização real de `dist/server.js`).
- **`npm run build`:** aprovado com código de saída `0` (`game-engine`, `api`, `web`).
- **`npx playwright test`:** **16/16** aprovados (`51,1s`) em Desktop e Mobile.
- **Docker / Docker Compose local:** `docker compose -f infrastructure/docker-compose.prod.yml config --quiet` não pôde ser executado localmente devido à ausência do daemon Docker/WSL (`WSL_E_DISTRO_NOT_FOUND`). **Não** declaramos execução de containers locais; a validação de build e subida dos containers deve ser feita na VPS01 durante o release.

---

## 6. Documentos Produzidos

- `docs/RELEASE_PLAN.md` (procedimento em 17 etapas)
- `docs/ROLLBACK_PLAN.md` (rollback granular por tipo de falha)
- `docs/PRODUCTION_MIGRATIONS.md` (auditoria e verificação pré/pós-migration)
- `docs/PRODUCTION_CHECKLIST.md` (checklist operacional)

---

## 7. Pendências que Exigem Verificação Direta na VPS01

1. Confirmar em `/opt/chegar-na-palavra/docker-compose.vps01.yml` se o nome do serviço da API na rede `cnp-network` é `api` ou `cnp-api` (para manter compatibilidade com `proxy_pass http://api:3333;` em `apps/web/nginx.conf`).
2. Confirmar as contagens atuais reais de `Word`, `WordCuration`, `AdminAuditLog` e `Game` no `cnp-postgres` antes do `migrate deploy`.
3. Confirmar comportamento do Cloudflare Tunnel com streams SSE (`/api/v1/rooms/:code/events` e `/api/v1/games/:gameId/events`) no domínio público após o release.
