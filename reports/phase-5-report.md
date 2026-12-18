# Relatório — Fase 5: Integração de Inteligência Artificial (Google Gemini)

**Data:** 18/12/2026  
**Status:** Concluída (módulo de IA desacoplado implementado, persistência Prisma validada no PostgreSQL real, testes automatizados e E2E aprovados)

---

## 1. Resumo da Implementação

Foi implementado o módulo auxiliar de inteligência artificial em `apps/api/src/modules/ai/` utilizando o SDK oficial `@google/genai`, estritamente isolado atrás da interface `AiProvider` e acessível apenas via endpoints administrativos protegidos por chave (`x-admin-key`). O fluxo principal do jogo permanece 100% determinístico e independente de IA.

---

## 2. Arquivos Criados e Alterados

- `apps/api/src/modules/ai/config.ts` (novo — leitura de `GEMINI_API_KEY`, `GEMINI_MODEL`, timeouts, lotes, concorrência, retries e `ADMIN_API_KEY`)
- `apps/api/src/modules/ai/schemas.ts` (novo — validação estrita de JSON estruturado e categorias controladas)
- `apps/api/src/modules/ai/provider.ts` (novo — interface `AiProvider`, `GeminiAiProvider` com `@google/genai`, timeout, retries e backoff exponencial)
- `apps/api/src/modules/ai/curationService.ts` (novo — cache em memória, verificação no banco antes de chamar IA, lotes, concorrência e persistência idempotente)
- `apps/api/src/modules/ai/adminRoutes.ts` (novo — endpoints administrativos protegidos por `x-admin-key`)
- `apps/api/src/app.ts` e `apps/api/src/server.ts` (registro das rotas administrativas de IA)
- `apps/api/prisma/schema.prisma` (modelos `WordCuration` e `ChallengeEvaluation`)
- `apps/api/tests/ai.test.ts` (novo) e `apps/api/tests/postgres.integration.test.ts` (atualizado)
- `apps/api/package.json`, `.env.example`, `docs/AI_INTEGRATION.md` (novo), `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `README.md`

---

## 3. Arquitetura da Integração e Modelo Gemini

- **Camada de abstração:** `AiProvider` permite trocar o provedor no futuro (ex.: NVIDIA NIM) sem alterar o restante da aplicação.
- **Modelo configurado por ambiente:** `GEMINI_MODEL` (padrão configurável `gemini-2.5-flash` em `.env.example`).
- **Controle de custos:** processamento em lotes (`AI_BATCH_SIZE=10`, máximo `50`), concorrência limitada (`AI_MAX_CONCURRENCY=2`), cache em memória limitado (`500` entradas), consulta prévia ao PostgreSQL para evitar reprocessamento, retries com backoff exponencial (`AI_MAX_RETRIES=2`) e gravação de `promptTokens` / `outputTokens`.

---

## 4. Endpoints Implementados (`/api/v1/admin/ai/*`)

Todos exigem `x-admin-key` válida (`503` se `ADMIN_API_KEY` ausente, `401` se inválida):
- `POST /api/v1/admin/ai/curate-words`
- `GET /api/v1/admin/ai/curations`
- `GET /api/v1/admin/ai/curations/pending`
- `POST /api/v1/admin/ai/evaluate-challenge` (valida caminho via BFS antes de consultar a IA)
- `GET /api/v1/admin/ai/challenge-evaluations`

---

## 5. Modelos Prisma Adicionados

- **`WordCuration`:** armazena definição, significado em PT-BR, familiaridade (`1–5`), categoria (`common`, `uncommon`, `rare`, `regional`, `obsolete`, `ambiguous`), justificativa, observações, provedor, modelo, `reviewStatus` (`pending_review`), `uncertain`, `promptTokens`, `outputTokens` e `analyzedAt`.
- **`ChallengeEvaluation`:** armazena avaliação auxiliar por par (`difficulty`, `startWord`, `targetWord`), `optimalDistance`, riscos de obscuridade/frustração, recomendação (`approve` | `review` | `reject`), justificativa e tokens.

---

## 6. Testes Executados e Chamadas Reais ao Gemini

- **Chamadas reais ao Gemini:** **não executadas**, pois `GEMINI_API_KEY` não está configurada neste ambiente (`ENV_GEMINI_KEY_UNSET`). Não houve simulação de chamada real.
- **Testes unitários com mocks (`apps/api/tests/ai.test.ts`):** **6/6 passando** (ausência/presença de API Key, JSON válido + tokens, JSON/schema inválido, retry/backoff em timeout e rate limit 429, processamento em lotes + cache, proteção `x-admin-key` + validação BFS prévia).
- **Testes reais contra PostgreSQL (`npm --workspace=apps/api run test:pg`):** **2/2 passando** (inclui persistência idempotente de `WordCuration` e `ChallengeEvaluation` com limpeza ao final).
- **Suíte completa (`npm run test`):** `@chegar/game-engine` **16/16** e `@chegar/api` **17/17** passando.
- **Playwright E2E (`npm run test:e2e`):** **4/4 passando** (Desktop e Mobile contra PostgreSQL real).
- **Build completo (`npm run build`):** aprovado sem erros.

---

## 7. Pendências e Próximos Passos

- **Pendência:** validar uma chamada real controlada em lote pequeno quando `GEMINI_API_KEY` e `ADMIN_API_KEY` estiverem configuradas no ambiente de homologação/produção.
- **Próximo passo recomendado:** avançar para a **Fase 6 — Persistência de Jogador, Estatísticas e Avaliação** após aprovação.
