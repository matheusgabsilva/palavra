# Relatório — Fase 4: Gerador e Seleção de Desafios

**Data:** 18/12/2026  
**Status:** Concluída (correção do dicionário, gerador de desafios, integração autoritativa API + frontend e testes automatizados aprovados)

---

## 1. Correção do Dicionário e Estatísticas Atualizadas

- **Ajuste em `apps/api/src/modules/dictionary/processor.ts`:** quando uma palavra é deduplicada entre fontes, se a primeira ocorrência estava bloqueada apenas por capitalização inicial (`proper_noun_capitalized`) e uma fonte posterior a traz em minúsculas (sem constar na `blocklist`), ela passa a ser aprovada (`status: 'approved'`, `isProperNoun: false`), preservando todas as origens em `sources[]`.
- **Reprocessamento (`dictionary:import`):**
  - Total único consolidado: `507.535` palavras
  - Aprovadas: **`499.077`** (antes: `498.034` — **+1.043 palavras comuns desbloqueadas**, incluindo `SINO` e `FONTE`)
  - Bloqueadas (nomes próprios exclusivos / capitalizados): **`8.458`** (antes: `9.501`)
  - Palavras de 4–7 letras aprovadas carregadas no `WordGraph`: **`85.185`** (antes: `84.645`)

---

## 2. Gerador de Desafios e Estratégia de Seleção

- Implementado em `packages/game-engine/src/challenges/challengeGenerator.ts`:
  - **`findEligibleTargets`**: executa uma única busca BFS limitada a `maxJumps` da dificuldade (`4→7`, `5→9`, `6→11`, `7→13`), coletando todos os destinos com `1 <= distance <= maxJumps`.
  - **`ChallengeGenerator`**: mantém cache LRU limitado (`maxCacheSize = 500`) por `${difficulty}:${startNormalized}`, evitando recalcular o BFS a cada re-sorteio.
  - **`drawTarget`**: aceita `previousTarget` (evita repetição imediata quando há mais de 1 destino elegível) e `seed` opcional (RNG Mulberry32) para reprodutibilidade em testes.
  - A distância ótima (`optimalDistance`) é calculada no backend e **não** é enviada ao frontend antes do encerramento da partida.

---

## 3. Integração API e Frontend

- **API (`apps/api`):**
  - `lexicalLoader.ts`: carrega o grafo de 4–7 letras uma única vez na inicialização do servidor.
  - `gameStore.ts`: gerencia partidas ativas em memória usando as funções puras do `@chegar/game-engine`.
  - `app.ts`: expõe `/api/v1/challenges/validate-start`, `/api/v1/challenges/draw`, `/api/v1/games` e ações `/move`, `/undo`, `/restart`, `/abandon`.
- **Frontend (`apps/web`):**
  - `src/services/api.ts`: cliente HTTP tipado conectado à API autoritativa.
  - `src/App.tsx`: fluxo real completo (seleção de dificuldade → validação da palavra inicial → sorteio/re-sorteio do destino → partida real com escada, desfazer, reiniciar, desistir → vitória com estrelas e derrota), com estados de carregamento e tratamento de erros.

---

## 4. Arquivos Criados e Modificados

- `apps/api/src/modules/dictionary/processor.ts` (corrigido)
- `apps/api/tests/dictionary.test.ts` (testes para `SINO`, `FONTE` e `Aarão`)
- `packages/game-engine/src/challenges/challengeGenerator.ts` (novo)
- `packages/game-engine/tests/challenges.test.ts` (novo)
- `packages/game-engine/src/index.ts`, `packages/game-engine/package.json`
- `apps/api/src/modules/challenges/lexicalLoader.ts` (novo)
- `apps/api/src/modules/game/gameStore.ts` (novo)
- `apps/api/src/app.ts` (novo), `apps/api/src/server.ts` (atualizado)
- `apps/api/tests/api.test.ts` (novo), `apps/api/package.json`
- `apps/web/src/services/api.ts` (novo), `apps/web/src/vite-env.d.ts` (novo), `apps/web/src/App.tsx` (atualizado)
- `docs/ARCHITECTURE.md` (atualizado)

---

## 5. Testes, Métricas e Build

- **`@chegar/game-engine`:** **16/16 testes passando** (incluindo `engine.test.ts`, `challenges.test.ts` e `performance.test.ts`).
  - Construção do grafo real (`85.185` palavras de 4–7 letras): **245,7 ms**; BFS entre **0,02 ms e 0,94 ms**.
- **`@chegar/api`:** **10/10 testes passando** (`dictionary.test.ts` + `api.test.ts` via `app.inject()`).
- **Build (`npm run build`):** validado após a criação de `vite-env.d.ts`.

---

## 6. Pendências e Limitações

- **Playwright CLI:** não instalado neste ambiente (`playwright-not-installed`); testes E2E em navegador real não foram executados nem simulados.
- **PostgreSQL real:** continua pendente de configuração de `DATABASE_URL` no `.env` local (partidas nesta fase utilizam `InMemoryGameStore`, mantendo a arquitetura pronta para Prisma).
- **Próxima etapa recomendada:** validar persistência real no PostgreSQL e E2E com Playwright, ou avançar para a **Fase 5 — Integração da IA (Gemini)** apenas após aprovação.
