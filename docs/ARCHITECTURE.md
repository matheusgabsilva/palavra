# Arquitetura — Chegar na Palavra

## Separação de camadas

1. **Frontend (`apps/web`)**: React 19 + TypeScript + Vite + Tailwind CSS v4. Responsável apenas pela apresentação, acessibilidade, responsividade e interação do jogador.
2. **Backend (`apps/api`)**: Node.js + Fastify + Prisma ORM. Fonte autoritativa das regras, validação de partidas, sorteio de destinos e persistência.
3. **Motor do jogo (`packages/game-engine`)**: Módulo TypeScript puro, sem dependências de banco ou interface, testável isoladamente com `node:test`. Contém:
   - `WordGraph` (`src/graph/wordGraph.ts`): grafo lexical indexado por tamanho e buckets com curinga (`*`) em $O(N \cdot L)$.
   - `findShortestPath` (`src/pathfinding/bfs.ts`): busca em largura (BFS) determinística com reconstrução de caminho e limite de profundidade opcional.
   - `validateMove` (`src/validation/moveValidator.ts`): validação autoritativa na ordem oficial das regras.
   - `createGameState` / `submitMove` / `undoMove` / `restartGame` (`src/game/gameSession.ts`): máquina de estados pura da partida e cálculo de estrelas.
4. **Banco de dados**: PostgreSQL 16 (via Docker Compose em produção/homologação).
5. **IA auxiliar (`apps/api/src/modules/ai/`)**: Camada desacoplada atrás da interface `AiProvider` (`GeminiAiProvider` com `@google/genai`). Usada apenas em endpoints administrativos protegidos por `x-admin-key` para curadoria lexical (`WordCuration`) e avaliação auxiliar de desafios (`ChallengeEvaluation`), nunca durante partidas.

## Endpoints da API

- `GET /health`: Health check da API e total de palavras no grafo em memória.
- `GET /api/v1/difficulties`: Lista oficial de dificuldades e limites configurados no motor.
- `POST /api/v1/challenges/validate-start`: Valida palavra inicial e verifica existência de destinos elegíveis via BFS limitado.
- `POST /api/v1/challenges/draw`: Sorteia/re-sorteia destino elegível evitando repetição imediata (sem expor `optimalDistance`).
- `POST /api/v1/games`: Valida o par e inicia partida autoritativa no servidor (`PrismaGameStore` quando PostgreSQL acessível, ou `InMemoryGameStore` como fallback).
- `GET /api/v1/games/:id`: Recupera o estado atual e a escada de uma partida existente.
- `POST /api/v1/games/:id/move`: Valida e registra jogada na escada.
- `POST /api/v1/games/:id/undo`: Desfaz a última jogada.
- `POST /api/v1/games/:id/restart`: Reinicia a partida mantendo o par original.
- `POST /api/v1/games/:id/abandon`: Encerra a partida por desistência.
- `POST /api/v1/admin/ai/curate-words`, `GET /api/v1/admin/ai/curations`, `GET /api/v1/admin/ai/curations/pending`, `POST /api/v1/admin/ai/evaluate-challenge`, `GET /api/v1/admin/ai/challenge-evaluations`: Endpoints administrativos de curadoria (protegidos por `x-admin-key`).
