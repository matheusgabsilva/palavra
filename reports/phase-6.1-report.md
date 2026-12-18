# Relatório — Fase 6.1: Homologação Manual do Painel Administrativo

**Data:** 18/12/2026  
**Status:** Concluída e aprovada em ponta a ponta (Desktop, Mobile, PostgreSQL real e Gemini real)

---

## 1. Configuração Validada (Sem Credenciais)

- `GEMINI_API_KEY` e `ADMIN_API_KEY` configuradas exclusivamente em `.env` na raiz (ignorado pelo Git).
- `apps/api/package.json` atualizado para carregar `../../.env` no script `start`.
- Modelo Gemini utilizado: `gemini-3.5-flash-lite`.

---

## 2. Problema Encontrado e Correção

- **Preflight CORS bloqueando `PATCH`:** durante a homologação E2E no navegador real (`localhost:5173 → localhost:3333`), a edição/aprovação via `PATCH /api/v1/admin/ai/curations/:id` falhou com `Failed to fetch` porque `@fastify/cors` não incluía `PATCH` nos métodos padrão.
- **Correção:** adicionado `methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']` em `apps/api/src/app.ts`.

---

## 3. Resultados da Homologação Funcional e Evidências no PostgreSQL

1. **Autenticação (`/admin`):**
   - Login com chave inválida rejeitado (`401 Chave administrativa inválida.`).
   - Login com `ADMIN_API_KEY` real emitindo cookie `HttpOnly` (`chegar_admin_session`).
   - Persistência da sessão confirmada após `page.reload()`.
   - Logout revogou a sessão e bloqueou o acesso após `page.reload()`.
2. **Dashboard e Gestão de Palavras:**
   - Indicadores reais carregados do PostgreSQL.
   - Busca por `SINO`, filtro por categoria (`common`) e ordenação (`familiarity:desc`) validados.
   - Edição de observação em modal, cancelamento de modal de rejeição, aprovação e restauração para `pending_review` executados com sucesso.
3. **Curadoria Gemini Real (2 palavras: `CASA`, `BOLA`):**
   - Executada via painel (`Executar Curadoria Sob Demanda`).
   - **Tokens consumidos na chamada real:** `69` prompt tokens e `213` output tokens.
   - **Idempotência:** na segunda execução (Mobile), as 2 palavras foram atendidas via banco/cache sem nova chamada à API Gemini.
4. **Evidências diretas no PostgreSQL (`psql`):**
   - **`WordCuration`:** `7` registros persistidos (`SINO`, `FOME`, `FIGO`, `FONTE`, `VINHO`, `CASA`, `BOLA`), todos com `Word.status = 'approved'` preservado intacto.
   - **`AdminAuditLog`:** `8` registros de auditoria gravados.

---

## 4. Testes Executados e Build

- **Playwright E2E (`npm run test:e2e`) contra PostgreSQL + Gemini reais:** **6/6 passando (`18.1s`)**
  - `chromium-desktop`: `admin-flow.spec.ts` (1/1) + `game-flow.spec.ts` (2/2).
  - `chromium-mobile`: `admin-flow.spec.ts` (1/1) + `game-flow.spec.ts` (2/2).
- **Testes unitários e contrato (`npm run test`):** `@chegar/game-engine` **16/16** e `@chegar/api` **19/19** passando.
- **Build completo (`npm run build`):** aprovado sem erros (`vite built in 1.78s`).

---

## 5. Pendências Restantes

- Nenhuma pendência bloqueadora para o painel administrativo.
- `ChallengeEvaluation` continua sem avaliações gravadas em produção até que um administrador solicite avaliação de desafio sob demanda.
