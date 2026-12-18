# Relatório — Fase 3: Motor do Jogo

**Data:** 18/12/2026  
**Status:** Concluída (motor determinístico, grafo otimizado, BFS, validações, testes unitários e benchmark com dicionário real aprovados)

---

## 1. Resumo da Implementação

Foi implementado o motor completo do jogo em `packages/game-engine`, independente de interface, banco de dados ou IA, cobrindo o grafo lexical otimizado, busca de menor caminho via BFS, validação estrita de jogadas e máquina de estados da partida (vitória, derrota, desfazer, reiniciar, desistir e avaliação por estrelas).

---

## 2. Arquivos Criados e Modificados

- `packages/game-engine/src/types.ts` — Tipos de validação (`MoveErrorCode`), resultado do BFS (`BfsResult`) e estado da partida (`GameState`).
- `packages/game-engine/src/graph/wordGraph.ts` — Classe `WordGraph` com indexação por tamanho e buckets de padrões curinga, além de normalização e contagem de diferenças.
- `packages/game-engine/src/pathfinding/bfs.ts` — Função `findShortestPath` (BFS determinística).
- `packages/game-engine/src/validation/moveValidator.ts` — Função `validateMove` na ordem oficial das regras.
- `packages/game-engine/src/game/gameSession.ts` — Funções `createGameState`, `submitMove`, `undoMove`, `restartGame`, `abandonGame` e `calculateStars`.
- `packages/game-engine/src/index.ts` — Exportações públicas do módulo.
- `packages/game-engine/tests/engine.test.ts` — Suíte de testes unitários obrigatórios.
- `packages/game-engine/tests/performance.test.ts` — Benchmark com o conjunto real do dicionário consolidado.
- `packages/game-engine/package.json` e `docs/ARCHITECTURE.md` — Atualizados.

---

## 3. Arquitetura do Grafo

- Cada palavra aprovada é normalizada (`A-Z`, sem acentos) e armazenada em `approvedByLength` (`Map<length, Map<normalized, canonical>>`).
- Palavras com `status === 'blocked'` ou `'pending'` ficam isoladas em `blockedWords` e não entram nos buckets de vizinhança, permitindo retornar o código específico `WORD_BLOCKED` sem permitir conexões.
- Não há conexões entre palavras de tamanhos diferentes.

---

## 4. Estratégia de Otimização Utilizada

Para evitar comparação ingênua $O(N^2 \cdot L)$, o `WordGraph` utiliza **indexação por buckets com curinga (`*`)**:
- Para cada palavra de comprimento $L$, são gerados $L$ padrões (ex.: `SINO` → `*INO`, `S*NO`, `SI*O`, `SIN*`).
- **Construção:** $O(N \cdot L)$.
- **Consulta de vizinhos:** $O(L \cdot \text{grau médio})$.

---

## 5. Implementação do BFS

- `findShortestPath(graph, startWord, targetWord, { maxDepth })`:
  - Utiliza fila com ponteiro (`head++`) para remoção em $O(1)$.
  - Mantém `depthMap` e `parentMap` para evitar ciclos e reconstruir o menor caminho em formas canônicas.
  - Retorna `{ found, distance, path, visitedCount }`.

---

## 6. Regras de Validação Implementadas

Ordem exata em `validateMove`:
1. Partida ativa (`GAME_NOT_ACTIVE`) e limite de saltos disponível (`MAX_JUMPS_REACHED`).
2. Entrada não vazia (`EMPTY_WORD`) e apenas letras (`INVALID_CHARACTERS`).
3. Mesmo tamanho da partida (`INVALID_LENGTH`).
4. Mesma palavra (`SAME_WORD`) ou diferença diferente de 1 letra (`INVALID_LETTER_DIFF`).
5. Palavra bloqueada (`WORD_BLOCKED`) ou ausente no dicionário (`WORD_NOT_FOUND`).
6. Palavra repetida na escada (`WORD_REPEATED`).

---

## 7. Testes Executados e Resultados

- **`@chegar/game-engine` (`npm --workspace=packages/game-engine run test`):** **12/12 testes passando** (0 falhas).
- **`@chegar/api` (`npm --workspace=apps/api run test`):** **7/7 testes passando** (0 falhas).
- **`npm run build`:** compilação TypeScript (`game-engine`, `api`, `web`) e bundle Vite concluídos com êxito.

---

## 8. Testes de Desempenho e Métricas

Executado em `tests/performance.test.ts` carregando as palavras de 4 a 7 letras de `dictionary/processed/words-consolidated.jsonl`:
- **Palavras aprovadas (4–7 letras) no grafo:** `84.645`
- **Tempo de construção do grafo:** `286,7 ms`
- **BFS `LADO → FIGO` (4 letras):** `1,11 ms` (`dist=3`, `visitados=435`)
- **BFS `CASA → SOPA` (4 letras):** `0,65 ms` (`dist=3`, `visitados=464`)
- **BFS `CARRO → BARCO` (5 letras):** `0,05 ms` (`dist=2`, `visitados=29`)
- **BFS `JANELA → CANETA` (6 letras):** `0,02 ms` (`dist=2`, `visitados=14`)

---

## 9. Problemas Encontrados

1. **Bloqueio por capitalização em palavras comuns na base consolidada da Fase 2:** durante o benchmark real, observou-se que palavras como `SINO` e `FONTE` constavam com inicial maiúscula em `pythonprobr-palavras` (`proper_noun_capitalized`) e, por isso, ficaram bloqueadas mesmo existindo em minúsculas em `ime-usp-br-utf8`.
   - **Ação recomendada:** na revisão do importador da Fase 2, se uma palavra existir em minúsculas em qualquer fonte aprovada, ela não deve herdar `isProperNoun = true` da outra fonte.

---

## 10. Pendências e Limitações

- Persistência real no PostgreSQL continua pendente de configuração de `DATABASE_URL` no `.env` local (não declarada como testada nesta fase).
- O gerador e sorteador de desafios ainda não foi implementado (escopo exclusivo da Fase 4).

---

## 11. Próximos Passos Recomendados

1. Ajustar a regra de deduplicação de capitalização no importador da Fase 2 (para desbloquear palavras como `SINO` e `FONTE` presentes em minúsculas na fonte complementar).
2. Avançar para a **Fase 4 — Gerador e Seleção de Desafios** (validação da palavra inicial no backend, seleção de destinos elegíveis via BFS, re-sorteio mantendo a origem e integração real com a interface).
