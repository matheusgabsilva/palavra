# Integração de Inteligência Artificial — Chegar na Palavra

## 1. Papel da IA na Arquitetura

A IA (Google Gemini API) atua **exclusivamente como camada auxiliar** de curadoria lexical e avaliação editorial de desafios.

**Limites obrigatórios:**
- A IA **nunca** aprova palavras diretamente no dicionário (`Word.status` não é alterado automaticamente).
- A IA **nunca** valida jogadas ou substitui o `WordGraph` / BFS.
- A IA **não** é chamada durante partidas ativas.

---

## 2. Configuração e Provedor

- **Provedor inicial:** Google Gemini API via SDK oficial `@google/genai`, atrás da interface `AiProvider` (`apps/api/src/modules/ai/provider.ts`).
- **Variáveis de ambiente (somente backend):**
  - `GEMINI_API_KEY`: chave de API (opcional; nunca exposta ao frontend ou logs).
  - `GEMINI_MODEL`: modelo configurável (ex.: `gemini-3.5-flash-lite`).
  - `GEMINI_TIMEOUT_MS`: timeout por chamada (padrão `15000` ms).
  - `AI_BATCH_SIZE`: tamanho máximo de lote (padrão `10`, limite `50`).
  - `AI_MAX_CONCURRENCY`: concorrência máxima de lotes (padrão `2`, limite `5`).
  - `AI_MAX_RETRIES`: tentativas extras com backoff exponencial em erros transitórios/rate limit (padrão `2`).
  - `ADMIN_API_KEY`: chave para proteção dos endpoints administrativos via header `x-admin-key`.

---

## 3. Endpoints Administrativos Internos

Todos exigem header `x-admin-key` válido (retornam `503` se `ADMIN_API_KEY` não estiver configurada e `401` se inválida):

- `POST /api/v1/admin/ai/curate-words`: curadoria em lote (máx. 50 palavras/chamada) com persistência em `WordCuration`.
- `GET /api/v1/admin/ai/curations`: consulta curadorias registradas.
- `GET /api/v1/admin/ai/curations/pending`: lista curadorias pendentes de revisão humana (`pending_review`).
- `POST /api/v1/admin/ai/evaluate-challenge`: avalia um par de palavras (exige caminho válido no BFS antes de consultar a IA) e persiste em `ChallengeEvaluation`.
- `GET /api/v1/admin/ai/challenge-evaluations`: lista avaliações de desafios registradas.

---

## 4. Controle de Custos, Cache e Funcionamento sem IA

- **Cache e Idempotência:** `AiCurationService` verifica cache em memória e registros existentes no PostgreSQL (`WordCuration` / `ChallengeEvaluation`) antes de chamar o Gemini, evitando reprocessamento.
- **Métricas de consumo:** `promptTokens` e `outputTokens` retornados por `usageMetadata` são persistidos no banco.
- **Resiliência:** na ausência de `GEMINI_API_KEY`, timeout, rate limit (429) ou resposta JSON inválida, o erro é tratado e registrado sem impedir o funcionamento do jogo.
