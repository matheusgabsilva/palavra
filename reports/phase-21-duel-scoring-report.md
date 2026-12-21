# Relatório — Fase 21: Reformulação Completa do Multiplayer (Duelo por Pontuação)

**Data:** 2026-12-21  
**Diretório:** `D:\Palavras`  
**Escopo:** Substituição do multiplayer por turnos/séries (Best of 3/5/7) pelo modelo de **Duelo Simultâneo por Pontuação**, reproduzindo a fórmula de pontuação do *Quem Sou Eu?*, com metas de 1.000, 2.000, 3.000 e 5.000 pontos e transição automática entre desafios  
**Parecer Final:** **APROVADO**

---

## 1. Resumo Executivo

O multiplayer do *Chegar na Palavra* foi reformulado para o formato de **Duelo Simultâneo por Pontuação**:
- Ambos os jogadores recebem exatamente o mesmo par `(startWord, targetWord)` e jogam simultaneamente contra um cronômetro oficial de **60 segundos** controlado pelo servidor.
- Cada participante constrói seu próprio caminho de palavras de forma independente e privada (o adversário não vê as palavras intermediárias enquanto o desafio está ativo).
- Ao resolver o desafio, o jogador recebe imediatamente seus pontos segundo a fórmula exata do *Quem Sou Eu?* e, quando ambos concluem ou o tempo expira, o servidor encerra a rodada, revela o comparativo e **avança automaticamente para o próximo desafio**, sem exigir clique em "Próxima rodada" nem retorno ao lobby.
- O primeiro participante a atingir a meta configurada (**Rápida 1.000**, **Clássica 2.000**, **Competitiva 3.000** ou **Longa 5.000**) vence o duelo atomicamente.

---

## 2. Arquitetura Anterior vs. Nova Arquitetura

| Aspecto | Arquitetura Anterior (Fases 14–20) | Nova Arquitetura (Fase 21 — Duelo) |
|---|---|---|
| Dinâmica | Turnos alternados em escada única compartilhada | Disputa simultânea e independente com o mesmo desafio |
| Meta de vitória | Séries Melhor de 3, 5 ou 7 | Metas de pontuação: 1.000, 2.000, 3.000 ou 5.000 pontos |
| Cronômetro | Timeout de 60s apenas por desconexão | Cronômetro oficial de 60s por desafio no servidor |
| Transição entre rodadas | Manual (botão "Próxima rodada" do anfitrião) | Automática via `DuelSseHub` após revelação do resultado |
| Privacidade | Escada única visível a todos | Escada privada durante a rodada; revelada ao final |

---

## 3. Fórmula de Pontuação Implementada

Implementada em `packages/game-engine/src/scoring/duelScoring.ts` (`calculateDuelScore`):

```ts
const base = Math.max(0, 110 - (attemptNumber * 10));
const tempoParaBonus = Math.min(60, Math.max(0, remainingSeconds));
const bonus = Math.round(100 * (tempoParaBonus / 60));
const earnedPoints = base + bonus;
```

- `attemptNumber` inicia em `1` a cada desafio.
- **Somente tentativas lexicais inválidas** incrementam `attemptNumber`; jogadas válidas intermediárias ou caminhos alternativos não geram penalidade.
- Erros e expiração do tempo nunca reduzem pontos já acumulados (`0` pontos se não resolver).

---

## 4. Comparação com a Fórmula do *Quem Sou Eu?*

- **Pontuação-base inicial:** 100 pontos (`110 - 1 * 10`).
- **Redução por tentativa inválida:** -10 pontos por tentativa, com piso em `0`.
- **Bônus de velocidade:** até 100 pontos proporcionais aos segundos restantes (limitado a 60s).
- **Pontuação máxima por desafio:** 200 pontos (`100 + 100`).
- **Adaptação ao *Chegar na Palavra*:** enquanto no *Quem Sou Eu?* cada palpite errado é uma tentativa, no *Chegar na Palavra* a construção válida da escada (mesmo em caminho alternativo) é livre de penalidade, penalizando apenas violações lexicais ou de regra.

---

## 5. Modelos e Migrations

Criada e aplicada localmente a migration aditiva `apps/api/prisma/migrations/20261221050000_add_duel_scoring/migration.sql` (preservando integralmente todas as tabelas e dados anteriores):

- **`Room`:** adicionados `duelMode` (`quick | classic | competitive | long`, padrão `'classic'`) e `duelTargetScore` (padrão `2000`).
- **`DuelMatch`:** partida de duelo vinculada à sala, com índice único parcial `DuelMatch_one_active_per_room_idx` garantindo no máximo 1 duelo `in_progress` por sala.
- **`DuelPlayerScore`:** pontuação acumulada, progresso, desafios concluídos/vencidos, melhor pontuação, tempo mais rápido e tentativas inválidas.
- **`DuelRound`:** desafio de 60s (`startedAt`, `endsAt`, `status`), com índice único parcial `DuelRound_one_active_per_duel_idx`.
- **`DuelRoundPlayerState`:** estado individual por jogador (`ladder`, `attemptNumber`, `invalidAttempts`, `validMoves`, `status`, `earnedPoints`, `solveTimeMs`).
- **`PlayerDuelStats`:** estatísticas persistentes por jogador (partidas disputadas/vencidas, pontuação total, desafios resolvidos, melhor pontuação, menor tempo e média de erros).

---

## 6. Endpoints e Eventos SSE

### Endpoints (`apps/api/src/modules/duel/duelRoutes.ts`)
- `POST /api/v1/rooms/:code/duel/start` — inicia duelo (e revanche na mesma sala).
- `GET /api/v1/rooms/:code/duel` — recupera o duelo mais recente da sala para o jogador autenticado.
- `GET /api/v1/duels/:duelId` — retorna estado personalizado (`myState` + `opponents` sem vazar `ladder` enquanto ativo).
- `POST /api/v1/duels/:duelId/moves` — valida jogada, atualiza escada/tentativas/pontuação transacionalmente e encerra rodada/duelo quando aplicável.
- `GET /api/v1/duels/:duelId/events` — stream SSE por duelo.
- `GET /api/v1/players/me/duel-stats` — retorna estatísticas acumuladas do jogador.

### Eventos SSE (`apps/api/src/modules/duel/duelSseHub.ts`)
- `duel_snapshot`, `duel_started`, `duel_player_solved`, `duel_round_finished`, `duel_round_started`, `duel_finished`, `player_disconnected`, `player_reconnected`.
- Cada cliente recebe payload **personalizado** (`broadcastPersonalized`) para impedir vazamento do caminho do adversário durante o desafio.

---

## 7. Fluxo Completo do Duelo

1. Anfitrião seleciona dificuldade e modalidade (`Rápida 1.000`, `Clássica 2.000`, `Competitiva 3.000` ou `Longa 5.000`) no lobby e clica em **Iniciar duelo**.
2. O backend cria `DuelMatch` e `DuelRound #1` com `endsAt = startedAt + 60s` e envia o mesmo desafio para ambos (preferindo distância >= 3 no nível Fácil para evitar vitórias triviais).
3. Ambos jogam simultaneamente. Quem resolve primeiro vê seus pontos (`+XXX pontos`) e aguarda o adversário ou o fim dos 60s.
4. Ao encerrar a rodada, `duel_round_finished` exibe o comparativo completo (pontos, tempo, erros e caminhos revelados) e agenda automaticamente `DuelRound #N+1` em 3,5s (`duel_round_started`).
5. Ao atingir a meta, o servidor encerra atomicamente `DuelMatch`, grava `PlayerDuelStats`, retorna `Room.status` para `waiting` e exibe a tela de campeão com **Revanche** (notificando também o adversário via SSE).

---

## 8. Interface Desktop e Mobile

- **`apps/web/src/components/MultiplayerViews.tsx`:** seletor das 4 modalidades de pontuação na criação e lobby, removendo referências visuais a Best of 3/5/7.
- **`apps/web/src/components/DuelGameView.tsx`:** área superior com placar, líder, barras de progresso até a meta; área central com cronômetro sincronizado com o servidor (`serverNow` vs `endsAt`), escada individual, contador de tentativas/erros e status privado do adversário; comparativo pós-rodada e tela de vitória com confete, histórico e revanche.

---

## 9. Correção do Bug de Continuidade Entre Rodadas

- **Causa raiz:** o modelo anterior exigia que o anfitrião clicasse manualmente em "Próxima rodada", e `startNextRound` bloqueava a transição com `PLAYERS_NOT_CONNECTED` sempre que um `EventSource` estivesse em reconexão momentânea.
- **Correção definitiva:**
  1. Transição **automática** controlada por timer no servidor (`DuelSseHub.scheduleNextRound`) sem depender de ação manual nem voltar ao lobby.
  2. `createNextRound` opera sobre todos os participantes ativos da sala (`status !== 'left'`) sem bloquear por oscilações transitórias de SSE.
  3. `recoverActiveTimers` no boot da API recupera tanto rodadas ativas (`active`) quanto transições pendentes entre rodadas (`in_progress` sem rodada `active`), evitando travamento após restart.

---

## 10. Testes Executados e Resultados

- **`@chegar/game-engine` (`npm test`):** **24/24 aprovados** (7 suítes, incluindo `duelScoring.test.ts` validando 60s, 45s, 30s, 15s, 1s, 0s, 1/2/5/10+ tentativas e metas 1k/2k/3k/5k).
- **`@chegar/api` (`npm test`):** **todas as 12 suítes aprovadas** com PostgreSQL real + HTTP/SSE (incluindo `duel.test.ts` cobrindo privacidade de caminho, penalidade apenas em erros, transição automática entre desafios, expiração de 60s, recuperação de timer após restart, concorrência simultânea na jogada vencedora, estatísticas `PlayerDuelStats` e revanche).
- **Build (`npm run build`):** aprovado nos 3 workspaces (`@chegar/game-engine`, `@chegar/api`, `@chegar/web`).
- **Playwright E2E (`npx playwright test`):** **16/16 aprovados** (**8 Desktop + 8 Mobile**, em 1.2m), incluindo `e2e/multiplayer-flow.spec.ts` com 2 contextos independentes validando modalidade Rápida, desafio idêntico simultâneo, erro lexical individual, conclusão do Desafio #1, reload no meio da rodada e transição automática para o Desafio #2 sem overflow horizontal.

> **Observação sobre Skills:** As skills `design-taste-frontend`, `web-design-guidelines` e `Playwright CLI` não estão instaladas neste ambiente; a validação E2E foi executada via `@playwright/test`.

---

## 11. Problemas Encontrados e Correções

- Import relativo em `duelScoring.test.ts` ajustado para `../dist/index.js` para execução direta no `node --test`.
- Strict-mode locator em `e2e/multiplayer-flow.spec.ts` ajustado para `getByText('Desafio #1', { exact: true })`.
- Notificação de **Revanche** no `DuelSseHub` ajustada (`sourceDuelId`) para enviar o novo duelo aos clientes ainda conectados no canal do duelo anterior.

---

## 12. Limitações e Pendências

- **Produção preservada:** Nenhuma alteração foi feita na VPS01, nenhum commit, push ou deploy foi realizado.

---

## 13. Evidências Técnicas

- Fórmula de pontuação e metas: `packages/game-engine/src/scoring/duelScoring.ts`.
- Persistência e regras transacionais: `apps/api/src/modules/duel/duelStore.ts`, `duelSseHub.ts`, `duelRoutes.ts`.
- Migration: `apps/api/prisma/migrations/20261221050000_add_duel_scoring/migration.sql`.
- Interface: `apps/web/src/components/DuelGameView.tsx`, `apps/web/src/components/MultiplayerViews.tsx`, `apps/web/src/App.tsx`.

---

## 14. Parecer Final

**APROVADO** — O Duelo Simultâneo por Pontuação está implementado, integrado e homologado localmente com PostgreSQL real, SSE e Playwright Desktop/Mobile, pronto para avaliação antes de qualquer publicação.
