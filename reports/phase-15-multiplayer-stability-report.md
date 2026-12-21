# Relatório — Fase 15: Estabilidade e Homologação Multiplayer

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Resultado Final:** **APROVADO**

---

## 1. Resumo Executivo

A homologação técnica da Fase 15 submeteu os módulos de identidade (Fase 12), salas/convites (Fase 13) e partidas por turnos (Fase 14) a testes reais de concorrência, desconexão simultânea, timeout de 60 segundos, reinicialização abrupta de processo da API, isolamento SSE, segurança, carga controlada e regressão completa (unitária, PostgreSQL real e Playwright Desktop/Mobile).

Durante a homologação, **3 problemas reais** foram identificados e corrigidos imediatamente com validação pós-correção aprovada em 100% das suítes.

---

## 2. Ambiente Utilizado

- **Sistema:** Windows local (`D:\Palavras`), Node.js v22, PostgreSQL 15 (`localhost:5432`, banco `chegar_na_palavra`).
- **Infraestrutura externa:** Nenhuma alteração na VPS01/VPS02/VPS03 ou ambiente de produção; nenhum deploy, commit ou push executado.

---

## 3. Cenários Executados

- **A — Concorrência e múltiplas salas:** criação simultânea de 5 salas, entrada de 8 jogadores na mesma sala, corrida de 5 jogadores simultâneos para a última vaga (`maxPlayers = 2`), jogadas concorrentes no mesmo turno, isolamento entre salas.
- **B — Reconexão e perda de conexão:** fechamento de socket SSE, `page.reload()` em partida ativa e recuperação por `playerToken`.
- **C — Timeout de 60 segundos:** desconexão do jogador da vez, uso da constante real `TURN_DISCONNECT_TIMEOUT_MS = 60.000ms` via `recoverActiveTimers`, transferência automática de turno, rejeição de jogada tardia com `NOT_YOUR_TURN` (`409`).
- **D — Todos os jogadores desconectados:** desconexão simultânea de todos os participantes levando a `status = paused`, limpeza do timer e retomada para `active` ao reconectar.
- **E — Reinicialização da API:** spawn real de `node dist/server.js`, criação de sala/partida, encerramento abrupto do processo (`kill`), novo processo `dist/server.js` e recuperação integral via PostgreSQL.
- **F — SSE em tempo real:** snapshot inicial, heartbeat, isolamento entre salas, desconexão/reconexão e encerramento.
- **G — Host e encerramento de salas:** saída durante partida ativa, transferência automática de anfitrião/turno, encerramento por vitória ou limite de saltos e bloqueio posterior.
- **H — Segurança da API:** autenticação `playerToken`, bloqueio de acesso externo (`403`), proteção contra `turnVersion` obsoleto (`409 STALE_TURN_VERSION`), ausência de `tokenHash` em payloads e rate limiting.
- **I — Desempenho e consumo:** partida completa com 8 jogadores na sala e carga controlada.

---

## 4. Resultados de Cada Cenário

| Cenário | Resultado | Observação |
|---|---|---|
| A. Concorrência e múltiplas salas | **APROVADO** | 1 vencedor e 4 `409 ROOM_FULL` na última vaga; 1 aceita e 1 rejeitada em jogada concorrente |
| B. Reconexão e perda de conexão | **APROVADO** | Validado via HTTP/SSE e `page.reload()` no Playwright Desktop e Mobile |
| C. Timeout de 60 segundos | **APROVADO** | `TURN_DISCONNECT_TIMEOUT_MS = 60.000ms` transferiu turno e rejeitou `NOT_YOUR_TURN` |
| D. Todos desconectados | **APROVADO** | Partida pausada (`paused`) e retomada (`active`) após correção de lock `FOR UPDATE` |
| E. Reinicialização da API | **APROVADO** | Processo `dist/server.js` reiniciado recuperou partida intacta do PostgreSQL |
| F. SSE em tempo real | **APROVADO** | Zero vazamento entre salas; detecção imediata de fechamento de socket |
| G. Host e encerramento | **APROVADO** | Saída mid-game agora passa o turno imediatamente; pós-fim bloqueia jogadas |
| H. Segurança da API | **APROVADO** | `403` para não-participantes, `401` sem token, `409` para turno/versão inválidos |
| I. Desempenho e consumo | **APROVADO** | Latência média de jogada `15,27ms` com 8 jogadores; `RSS 128,2 MB`, `Heap 38 MB` |

---

## 5. Testes Reais com PostgreSQL

- `apps/api/tests/stability.phase15.test.ts` (2/2 aprovados contra `localhost:5432`, incluindo processo real `dist/server.js`).
- `apps/api/tests/multiplayer.test.ts` (1/1 aprovado contra `localhost:5432`).
- `apps/api/tests/rooms.test.ts` (2/2 aprovados contra `localhost:5432` + HTTP SSE).
- `apps/api/tests/players.test.ts` (3/3 aprovados, incluindo reinicialização de `PrismaClient`).

---

## 6. Testes Automatizados e Respectivos Resultados

- **`npm test`:**
  - `@chegar/game-engine`: **20/20 aprovados** (6 suítes).
  - `@chegar/api`: **28/28 aprovados** (9 suítes).
- **`npm --workspace=apps/api exec -- tsx --test tests/stability.phase15.test.ts`:** **2/2 aprovados**.
- **`npx playwright test`:** **16/16 aprovados (`51,3s`)** em Desktop (`chromium-desktop`) e Mobile (`chromium-mobile`), cobrindo jogo individual, personalizado, tutorial/áudio/contraste, identidade, salas, multiplayer por turnos (2 contextos) e painel admin + Gemini.

---

## 7. Testes de Concorrência

- Corrida de 5 jogadores na última vaga (`Room`): 1 entrada aceita (`200`) e 4 rejeitadas (`409 ROOM_FULL`) via `SELECT ... FOR UPDATE`.
- Corrida de 2 jogadas simultâneas no mesmo turno (`MultiplayerGame`): 1 aceita e 1 rejeitada via `SELECT ... FOR UPDATE` + `@@unique([gameId, turnVersion])`.
- Corrida de 2 desconexões SSE simultâneas (`syncConnectionState`): serializada via `SELECT ... FOR UPDATE` em `"MultiplayerGame"`.

---

## 8. Testes de Recuperação após Reinicialização

- `Cenário E` em `tests/stability.phase15.test.ts`: processo `dist/server.js` encerrado via `kill()` com partida ativa e reiniciado em novo processo na porta `3399`, confirmando recuperação completa via PostgreSQL e `recoverActiveTimers`.

---

## 9. Resultados de SSE

- Conexões isoladas por `roomCode` e `gameId`.
- Detecção de encerramento reforçada em `reply.raw`, `reply.raw.socket`, `request.raw` (`close` e `aborted`) com guarda idempotente.
- Timer de turno cancelado automaticamente ao pausar a partida (`status = 'paused'`) e re-agendado na retomada caso o jogador da vez permaneça desconectado.

---

## 10. Análise de Segurança

- Todos os endpoints de sala e partida exigem token de jogador válido (`hashPlayerToken` SHA-256).
- Participação verificada no servidor (`PLAYER_NOT_IN_GAME` -> `403`, `FORBIDDEN_HOST_ONLY` -> `403`).
- `tokenHash` e chaves administrativas nunca expostos em respostas REST ou eventos SSE.
- Rate limiting ativo em `app.ts` (`240 req/min` geral, `30 req/min` em registro/criação de sala, `20 req/min` em rotas admin sensíveis).

---

## 11. Métricas de Desempenho (Ambiente Local)

- **Sala com 8 jogadores + partida até vitória:** latência média por jogada **`15,27 ms`**, fluxo completo **`55,02 ms`**.
- **Consumo do processo de teste/API:** `RSS = 128,2 MB`, `Heap Used = 38,0 MB`.
- **Suíte E2E completa (16 cenários reais em navegador):** **`51,3 s`**.

---

## 12. Problemas Encontrados e 13. Correções Implementadas

1. **Race condition em desconexões simultâneas (`syncConnectionState`):**
   - *Causa raiz:* `PrismaMultiplayerStore.syncConnectionState` não bloqueava `"MultiplayerGame"` com `FOR UPDATE`; sob `READ COMMITTED`, duas desconexões simultâneas liam o outro jogador ainda conectado e não pausavam a partida.
   - *Correção:* adicionado `SELECT "id", "roomId", "status" FROM "MultiplayerGame" WHERE "id" = ${gameId} FOR UPDATE` em `apps/api/src/modules/multiplayer/multiplayerStore.ts`.
2. **Timer pendente durante pausa / retomada em `MultiplayerSseHub`:**
   - *Causa raiz:* `multiplayerSseHub.ts` não limpava o timer ao entrar em `paused`, nem re-agendava se outro jogador retomasse a partida enquanto o jogador da vez seguia desconectado; além disso, ouvia apenas `reply.raw.on('close')`.
   - *Correção:* limpeza de timer em `paused`, re-agendamento na retomada e listeners em `reply.raw`, `reply.raw.socket` e `request.raw` (`close` / `aborted`) em `multiplayerSseHub.ts`, `roomSseHub.ts` e `multiplayerRoutes.ts`.
3. **Saída explícita de jogador durante partida ativa (`POST /rooms/:code/leave`):**
   - *Causa raiz:* se o jogador da vez saísse da sala via REST durante partida ativa, o turno aguardava o timeout em vez de passar imediatamente.
   - *Correção:* adicionado callback `onParticipantLeft` em `roomRoutes.ts` / `app.ts` acionando `advanceTurnOnTimeout` e emitindo `turn_changed` imediatamente.

---

## 14. Pendências e Limitações

- **Arquitetura SSE single-instance:** `RoomSseHub` e `MultiplayerSseHub` mantêm conexões em memória local do processo Node.js (decisão documentada desde a Fase 13/14; em escala multi-instância será necessário sticky sessions ou pub/sub Redis).
- **Nenhuma pendência bloqueante** para o ambiente local ou para o planejamento de publicação.

---

## 15. Resultado Final

**APROVADO** — Todos os critérios da Fase 15 atendidos, build completo aprovado (`npm run build`), regressão integral aprovada (`20/20` game-engine, `28/28` API, `2/2` estabilidade/restart, `16/16` Playwright Desktop/Mobile), sem commit, push ou deploy executados.
