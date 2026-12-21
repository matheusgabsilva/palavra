# Relatório — Fase 14: Motor de Partidas Multiplayer por Turnos

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Status:** Concluída (modelos `MultiplayerGame` e `RoomMove` + migration local, controle transacional de turnos com `FOR UPDATE` + `turnVersion`, reuso integral de `validateMove` do `@chegar/game-engine`, SSE em tempo real com timeout de 60s e recuperação pós-restart, UI completa e testes reais no PostgreSQL + Playwright 2 contextos em Desktop e Mobile aprovados).

---

## 1. Resumo das Entregas

- **Banco de Dados (`apps/api/prisma/schema.prisma`):**
  - Adicionado `MultiplayerGame` (`turnOrder[]`, `currentTurnIndex`, `currentTurnPlayerId`, `turnVersion`, `totalMoves`, `winnerPlayerId`, `result: won | no_winner`, `turnStartedAt`, `startedAt`, `finishedAt`) e reutilizado o nome documentado `RoomMove` com `@@unique([gameId, turnVersion])` e `@@unique([gameId, moveNumber])`.
  - Migration `20261221030000_add_multiplayer_turns` aplicada apenas no PostgreSQL local (`localhost:5432`).
- **Backend Autoritativo (`apps/api/src/modules/multiplayer/`):**
  - `multiplayerStore.ts`: `PrismaMultiplayerStore` e `InMemoryMultiplayerStore` reutilizando `validateMove` e `ChallengeGenerator.drawAutoChallenge` de `@chegar/game-engine` (zero duplicação de regras).
  - Controle de concorrência com `SELECT ... FOR UPDATE` em `"MultiplayerGame"`, validação de `NOT_YOUR_TURN`, `STALE_TURN_VERSION`, `GAME_FINISHED`, `WORD_ALREADY_USED`, `INVALID_MOVE` e `PLAYER_NOT_IN_GAME`.
  - Vitória imediata ao alcançar `targetWord`, encerramento `no_winner` ao atingir `maxJumps`, pausa automática quando 0 participantes estão conectados e timeout de `60s` para passar o turno em caso de desconexão do jogador da vez (com recuperação via `recoverActiveTimers` no boot de `server.ts`).
  - `multiplayerRoutes.ts` e `multiplayerSseHub.ts`: endpoints `POST /api/v1/rooms/:code/start`, `GET /api/v1/rooms/:code/game`, `GET /api/v1/games/:id`, `POST /api/v1/games/:gameId/moves` e `GET /api/v1/games/:gameId/events`.
- **Frontend (`apps/web/src/`):**
  - `multiplayerApi.ts` e `MultiplayerGameView.tsx`: escada compartilhada em tempo real, destaque de autoria por jogada, indicador de turno, bloqueio de envio fora da vez, tela de vitória/empate por limite com duração e retorno ao lobby.

---

## 2. Testes Executados e Resultados Reais

- **`npm test`:**
  - `@chegar/game-engine`: **20/20** aprovados.
  - `@chegar/api`: **28/28** aprovados, incluindo `tests/multiplayer.test.ts` contra PostgreSQL real (`localhost:5432`):
    - Início pelo host, mesmo desafio para todos, alternância circular, jogada fora do turno, jogada inválida sem consumo de turno, versão desatualizada, palavra repetida.
    - Concorrência real (`Promise.allSettled`) no mesmo turno confirmando 1 aceita e 1 rejeitada.
    - Persistência após reinicialização do `PrismaClient`.
    - Desconexão, recuperação de timer e avanço automático após timeout.
    - Vitória imediata + bloqueio posterior e encerramento `no_winner` ao atingir `maxJumps`.
- **`npx playwright test` (16/16 aprovados em `44,8s`):**
  - `e2e/multiplayer-flow.spec.ts` com **2 contextos independentes** em **Desktop (`chromium-desktop`, `5,3s`)** e **Mobile (`chromium-mobile`, `3,0s`)**: criação de sala, entrada, início pelo host, mesmo desafio para ambos, bloqueio de campo fora do turno, alternância real de jogadas até a vitória, reconexão por `page.reload()` durante a partida e bloqueio de novas jogadas ao final.
  - Todos os testes de `e2e/rooms-flow.spec.ts`, `e2e/game-flow.spec.ts` e `e2e/admin-flow.spec.ts` aprovados em Desktop e Mobile.
- **`npm run build`:** aprovado (`@chegar/game-engine`, `@chegar/api` e `@chegar/web`).

---

## 3. Documentação Atualizada

- `docs/multiplayer-rooms-architecture.md` atualizado com o modelo de dados, contratos REST/SSE, concorrência, timeout/recuperação e limitação de SSE em múltiplas instâncias (sem Redis nesta fase).

---

## 4. Confirmação de Preservação de Produção

Confirma-se explicitamente que:
- O jogo individual, as salas da Fase 13 e o dicionário permanecem preservados.
- **Nenhuma** migration foi aplicada na VPS ou banco de produção, e **nenhum** deploy foi executado.
