# Relatório — Fase 5.1: Homologação Real da Integração Gemini

**Data:** 18/12/2026  
**Status:** Concluída com chamada real validada e persistida no PostgreSQL

---

## 1. Configuração Utilizada (Sem Credenciais)

- **Provedor:** `gemini` (`@google/genai`)
- **Variável de autenticação:** `GEMINI_API_KEY` carregada exclusivamente via `.env` local (ignorado pelo Git).
- **Modelo padrão atualizado:** `gemini-3.5-flash-lite` (configurável por `GEMINI_MODEL`).
- **Script de homologação:** `apps/api/scripts/homologate-gemini.ts`.

---

## 2. Problemas Encontrados e Correções

1. **Modelo `gemini-2.5-flash` indisponível (404 NOT_FOUND):** na primeira tentativa real, a API Gemini informou que `models/gemini-2.5-flash` não está mais disponível para novos usuários, recomendando `models/gemini-3.5-flash-lite`.
   - **Correção:** atualizado o modelo padrão em `apps/api/src/modules/ai/config.ts`, `.env.example` e `docs/AI_INTEGRATION.md` para `gemini-3.5-flash-lite`.
2. **Pico temporário de demanda (503 UNAVAILABLE):** em uma execução intermediária, o provedor retornou `503 UNAVAILABLE` na primeira tentativa e respondeu normalmente na execução seguinte, demonstrando o tratamento gracioso de erros sem derrubar o sistema.

---

## 3. Resultados da Chamada Real e Tokens Consumidos

- **Lote processado:** 6 palavras reais (`SINO`, `FOME`, `LADO`, `FIGO`, `FONTE`, `VINHO`).
- **Tokens consumidos (informados via `usageMetadata`):**
  - `promptTokens`: **`82`**
  - `outputTokens`: **`659`**
- **Registros persistidos em `WordCuration` no PostgreSQL (`6/6`):**
  - `SINO` — `category: common`, `familiarity: 5`, `reviewStatus: pending_review`, `uncertain: false`
  - `FOME` — `category: common`, `familiarity: 5`, `reviewStatus: pending_review`, `uncertain: false`
  - `LADO` — `category: common`, `familiarity: 5`, `reviewStatus: pending_review`, `uncertain: false`
  - `FIGO` — `category: common`, `familiarity: 4`, `reviewStatus: pending_review`, `uncertain: false`
  - `FONTE` — `category: common`, `familiarity: 5`, `reviewStatus: pending_review`, `uncertain: false`
  - `VINHO` — `category: common`, `familiarity: 5`, `reviewStatus: pending_review`, `uncertain: false`

---

## 4. Idempotência e Isolamento do Motor

- **Idempotência verificada:** ao reexecutar `homologate-gemini.ts` sem `--force`, o resultado foi `fromCacheOrDb: 6`, `processedByAi: 0`, `totalPromptTokens: 0`, `totalOutputTokens: 0` (nenhuma chamada extra à API Gemini).
- **Isolamento do jogo:** nenhuma regra de jogo, BFS ou status das palavras (`Word.status = 'approved'`) foi alterado pela IA.

---

## 5. Testes Executados e Build

- **`npm run test`:** `@chegar/game-engine` **16/16 passando**; `@chegar/api` **17/17 passando**.
- **`npm run build`:** compilação completa (`game-engine`, `api` e `web`) aprovada sem erros (`vite built in 2.01s`).

---

## 6. Pendências e Limitações

- `ADMIN_API_KEY` não foi configurada no `.env` local; portanto, os endpoints HTTP `/api/v1/admin/ai/*` permanecem protegidos (retornando `503 ADMIN_DISABLED`), com sua lógica validada via testes automatizados em `apps/api/tests/ai.test.ts`.
