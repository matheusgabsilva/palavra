# Relatório — Fase 18B: Multiplayer por Séries (Melhor de 3, 5 ou 7)

**Data:** 2026-12-21  
**Diretório:** `D:\Palavras`  
**Escopo:** Séries competitivas multiplayer (`best_of_3`, `best_of_5`, `best_of_7`), continuidade da sala entre rodadas e placar persistente em PostgreSQL  
**Status:** **APROVADO**

---

## 1. Arquitetura Implementada

As partidas multiplayer isoladas foram evoluídas para **séries competitivas com múltiplas rodadas** dentro da mesma sala:

| Formato | Código | Vitórias Necessárias (`targetWins`) |
|---|---|---:|
| Melhor de 3 | `best_of_3` | 2 |
| Melhor de 5 | `best_of_5` | 3 |
| Melhor de 7 | `best_of_7` | 4 |

- **Continuidade da Sala:** Ao término de cada rodada, a sala **não** é mais marcada como `finished` nem os participantes são desconectados. A sala permanece em `in_progress` enquanto a série está ativa e retorna para `waiting` quando um campeão é definido, preservando todos os participantes, tokens, host, conexões SSE e permitindo iniciar uma **nova série** na mesma sala.
- **Rotação justa do turno inicial:** A cada nova rodada (`roundNumber >= 2`), a ordem inicial de jogada rotaciona entre os participantes ativos (`(roundNumber - 1) % activePlayers.length`), evitando que o mesmo jogador sempre dê o primeiro passo.

---

## 2. Modelo de Dados e Migration

### Alterações em `apps/api/prisma/schema.prisma`
- **`Room`:** Adicionado `seriesFormat String @default("best_of_3")` e relação `series MultiplayerSeries[]`.
- **`MultiplayerSeries` (novo):** `id`, `roomId`, `format`, `targetWins`, `status` (`in_progress | finished | cancelled`), `winnerPlayerId`, `currentRoundNumber`, `startedAt`, `finishedAt`, `updatedAt`.
- **`MultiplayerSeriesScore` (novo):** `id`, `seriesId`, `playerId`, `wins`, `updatedAt`, com `@@unique([seriesId, playerId])`.
- **`MultiplayerGame`:** Adicionados `seriesId String?` e `roundNumber Int @default(1)`, com `@@unique([seriesId, roundNumber])`.

### Migration Local
- Criada e aplicada localmente em PostgreSQL: `apps/api/prisma/migrations/20261221040000_add_multiplayer_series/migration.sql`.
- Inclui dois índices únicos parciais no PostgreSQL para proteção estrutural de concorrência:
  - `MultiplayerSeries_one_active_per_room_idx`: garante no máximo 1 série `in_progress` por sala.
  - `MultiplayerGame_one_active_per_series_idx`: garante no máximo 1 rodada `active`/`paused` por série.
- **Produção não alterada:** Nenhuma migration foi aplicada na VPS.

---

## 3. Endpoints e Regras de Negócio

### Salas (`apps/api/src/modules/rooms/`)
- `POST /api/v1/rooms`: aceita `seriesFormat` (`best_of_3` padrão, `best_of_5`, `best_of_7`), validado no backend.
- `PATCH /api/v1/rooms/:code`: permite ao anfitrião alterar `seriesFormat` enquanto `room.status === 'waiting'` ou `'starting'`. Após o início da série (`in_progress`), qualquer tentativa retorna `409 ROOM_NOT_WAITING`. Convidados recebem `403 FORBIDDEN_HOST_ONLY`.

### Séries e Rodadas (`apps/api/src/modules/multiplayer/`)
- `POST /api/v1/rooms/:code/start`: cria a `MultiplayerSeries`, inicializa `MultiplayerSeriesScore` (`wins: 0`) para todos os participantes conectados e cria a Rodada 1.
- `POST /api/v1/rooms/:code/rounds/next`: exclusivo do anfitrião. Usa transação com `SELECT ... FOR UPDATE` em `Room` e `MultiplayerSeries`, valida que não há rodada ativa (`ROUND_STILL_ACTIVE`) e que a série não terminou (`SERIES_ALREADY_FINISHED`), evita repetir o desafio da rodada anterior e cria a próxima rodada.
- `POST /api/v1/rooms/:code/series/new`: exclusivo do anfitrião. Permite iniciar uma nova série na mesma sala com os mesmos participantes após o término da série anterior.
- `GET /api/v1/rooms/:code/series`: retorna o resumo atualizado da última série da sala.

---

## 4. Eventos SSE e Continuidade em Tempo Real

- Novos eventos adicionados ao `MultiplayerSseHub`: `round_started`, `series_started` e `series_finished`.
- Ao iniciar a próxima rodada (`POST /rounds/next`) ou nova série (`POST /series/new`), o backend transmite `round_started` no canal da rodada anterior (`previousGameId`) e `room_updated` no `RoomSseHub`.
- No frontend (`apps/web/src/App.tsx`), os clientes conectados à rodada anterior recebem o objeto `game` da nova rodada e trocam automaticamente a assinatura SSE para o novo `game.id` sem sair da sala ou recarregar a página.

---

## 5. Regras de Pontuação e Concorrência

- **Vitória na rodada:** Dentro da mesma transação com `FOR UPDATE` em `MultiplayerGame` e `MultiplayerSeries`, o vencedor recebe `+1` em `MultiplayerSeriesScore`. Se `wins >= targetWins`, a série é marcada como `finished`, `winnerPlayerId` é definido e `Room.status` volta para `waiting` (mantendo todos na sala).
- **Empate / Limite de saltos (`no_winner`):** Nenhum jogador pontua; a série permanece `in_progress` e uma nova rodada pode ser iniciada.
- **Proteção contra duplicidade:** Jogadas após encerramento retornam `GAME_FINISHED`; chamadas concorrentes de `startNextRound` permitem apenas 1 criação (`ROUND_STILL_ACTIVE` na segunda).

---

## 6. Interface (Preservando Fase 18A)

- **Criação e Lobby (`MultiplayerViews.tsx`):** Seletor visual de formato (`Melhor de 3`, `Melhor de 5`, `Melhor de 7`) com indicação das vitórias necessárias, badge permanente no lobby e bloqueio após o início.
- **Partida e Placar (`MultiplayerGameView.tsx`):** Placar permanente exibindo `Rodada N`, formato, meta de vitórias, pontuação individual (`wins/targetWins`) e destaque de turno ativo (`.active-turn-ring`).
- **Fim de Rodada / Campeão:** Botão **"Próxima rodada"** para o anfitrião (e estado de espera para convidados) entre rodadas; tela especial de campeão ao atingir `targetWins` com `<ConfettiBurst />`, histórico das rodadas e botão **"Nova série"** na mesma sala.

---

## 7. Recuperação após Quedas e Reinicialização

- O estado da série, placar (`MultiplayerSeriesScore`), histórico de rodadas e `turnVersion` são persistidos no PostgreSQL.
- Em caso de refresh de página, queda de SSE ou reinicialização da API (`PrismaClient`), `GET /api/v1/rooms/:code/game` e `GET /api/v1/rooms/:code/series` restauram integralmente a série, placar e rodada ativa, e `recoverActiveTimers` mantém a recuperação dos timers de turno.

---

## 8. Testes Executados e Resultados

### Testes Automatizados e Reais no PostgreSQL (`npm test`)
- `@chegar/game-engine`: **20/20 aprovados** (6 suítes).
- `@chegar/api`: **30/30 aprovados** (10 suítes), incluindo a nova suíte `apps/api/tests/series.test.ts` contra PostgreSQL real:
  - Alteração de formato `best_of_3` / `best_of_5` / `best_of_7` e bloqueio após início.
  - Fluxo completo Melhor de 3 com 3 jogadores até campeão (2 vitórias).
  - Concorrência em `startNextRound` (apenas 1 aceita).
  - Bloqueio de pontuação dupla em rodada encerrada (`GAME_FINISHED`).
  - Nova série na mesma sala com placar zerado.
  - Persistência após reinicialização do `PrismaClient`.
  - Rodada empatada (`no_winner`) sem pontuar + sala com 8 jogadores em `best_of_7`.

### Build Completo (`npm run build`)
- `@chegar/game-engine`, `@chegar/api` e `@chegar/web` compilados sem erros (`dist/assets/index-Diok3g5M.css` 66.86 kB, `dist/assets/index-C2DFKyrX.js` 393.75 kB).

### Playwright Desktop e Mobile (`npx playwright test`)
- **16/16 aprovados** (**8 Desktop + 8 Mobile**, em 1.1m), incluindo `e2e/multiplayer-flow.spec.ts` com 2 contextos independentes validando Rodada 1 -> vitória -> placar atualizado -> botão **Próxima rodada** -> chegada da **Rodada 2** em tempo real via SSE sem sair da sala, além de regressão completa (jogo individual, modo personalizado, perfil/avatares, salas, admin).

---

## 9. Problemas Encontrados e Corrigidos

- Inserção duplicada de bloco JSX em `JoinRoomView` durante edição inicial em `MultiplayerViews.tsx` (identificada no `tsc -b` e removida imediatamente).
- Dependência de ordem de turno em grafo linear nos testes automatizados `multiplayer.test.ts` e `series.test.ts`, ajustada para validação determinística contra o grafo real.

---

## 10. Pendências e Restrições

- **Nenhuma pendência técnica bloqueante.**
- **Produção preservada:** Nenhum acesso à VPS, nenhum commit, push ou deploy foi realizado. Aguardando avaliação do usuário antes de qualquer etapa de publicação.
