# Relatório — Fase 4.1: Estabilização e Validação Integrada

**Data:** 18/12/2026  
**Status:** Concluída com ressalva de infraestrutura local (E2E real em navegador aprovado 4/4; persistência Prisma implementada com transações, mas execução contra PostgreSQL local bloqueada por `sspi` e ausência de Docker/WSL)

---

## 1. Resumo da Estabilização

Foi implementada a camada de persistência transacional em PostgreSQL via Prisma (`PrismaGameStore`), adicionado o endpoint `GET /api/v1/games/:id` com recuperação automática da partida por URL no frontend (`?game=<id>`), e instalada/executada a suíte E2E real com Playwright em Chromium Desktop e Mobile.

---

## 2. Situação Anterior e Alterações Realizadas

- **Antes:** `apps/api` utilizava exclusivamente `InMemoryGameStore` síncrono e não possuía `GET /api/v1/games/:id` nem testes E2E em navegador real.
- **Depois:**
  - Interface assíncrona `GameStore` em `apps/api/src/modules/game/gameStore.ts`.
  - Implementação `PrismaGameStore` em `apps/api/src/modules/game/prismaGameStore.ts` com transações (`$transaction`), criação de `Challenge`, `Game` e `GameMove`, desfazer, reiniciar e desistir.
  - `apps/api/src/server.ts` tenta conectar ao PostgreSQL via `PrismaClient` e utiliza `PrismaGameStore` quando disponível, com fallback explícito e registrado para `InMemoryGameStore` se o banco estiver inacessível.
  - `apps/web/src/App.tsx` e `apps/web/src/services/api.ts`: suporte a `GET /api/v1/games/:id` e recuperação da partida ativa após recarregar a página.

---

## 3. Configuração PostgreSQL

- Verificado serviço local `postgresql-x64-15` (PostgreSQL 15.12) escutando na porta `5432`.
- Criado o banco `chegar_na_palavra` via `psql` local e configurado `.env` (ignorado pelo Git).
- **Bloqueio encontrado no ambiente Windows:**
  - A consulta a `pg_hba_file_rules` mostrou que a instância local do PostgreSQL 15 está configurada com `auth_method = sspi` para `127.0.0.1` e `::1`.
  - O Prisma Schema Engine / Query Engine não suporta autenticação `sspi`, retornando `authentication error: unsupported authentication method` ao executar `prisma db push` e `prisma.$connect()`.
  - Docker Compose também permanece indisponível no ambiente (`WSL_E_DISTRO_NOT_FOUND`).
  - Conforme diretriz do projeto, não foram alteradas configurações globais do serviço PostgreSQL nem simulados resultados de banco.

---

## 4. Persistência Implementada (`PrismaGameStore`)

- `create`: cria `Challenge`, `Game` e `GameMove` inicial (`stepOrder: 0`) em uma única transação.
- `get`: recupera `Game` com `challenge` e `moves` ordenados por `stepOrder`, ocultando `optimalDistance` enquanto `status` for `active` ou `abandoned`.
- `move`: valida via `@chegar/game-engine` e, em transação, atualiza `jumpsUsed`, `status`, `stars`, `finishedAt` e cria o novo `GameMove`.
- `undo`: remove o último `GameMove` e atualiza `jumpsUsed` em transação.
- `restart`: remove `GameMove` com `stepOrder > 0` e restaura `Game` para `active` e `jumpsUsed: 0`.
- `abandon`: marca `status: 'abandoned'` e `finishedAt`.

---

## 5. Alterações no Prisma

- `apps/api/prisma/schema.prisma`: adicionado `updatedAt DateTime @updatedAt` no modelo `Game`.
- `npx --workspace=apps/api prisma generate`: executado com sucesso.
- `npx --workspace=apps/api prisma db push`: falhou devido ao bloqueio `sspi` relatado na Seção 3.

---

## 6. Configuração do Playwright

- Instalado `@playwright/test` como `devDependency` e navegador `chromium` (`chromium-1260`).
- Criado `playwright.config.ts` com `webServer` automático para `apps/api` (`3333`) e `apps/web` (`5173`), cobrindo os projetos `chromium-desktop` (`Desktop Chrome`) e `chromium-mobile` (`Pixel 5`).
- Adicionado script `"test:e2e": "playwright test"` em `package.json`.

---

## 7. Testes E2E Executados e Resultados

Comando executado: `npm run test:e2e`  
Resultado: **4/4 testes passando (`10.7s`)** em navegador real (`chromium-desktop` e `chromium-mobile`):
1. Abertura da aplicação, seleção de dificuldade, validação de erro/sucesso da palavra inicial, sorteio e re-sorteio do destino, início da partida, jogada válida (`SINO → SONO`), recuperação após `page.reload()` (`GET /api/v1/games/:id`), desfazer, reiniciar e desistir — **Aprovado (Desktop e Mobile)**.
2. Conclusão determinística de partida com vitória (`SINO → SONO` via interceptação controlada no `/draw`) e exibição de 3 estrelas — **Aprovado (Desktop e Mobile)**.

*(Nota: os testes E2E rodaram contra a API usando `InMemoryGameStore` devido ao fallback automático causado pelo erro `sspi` no PostgreSQL local.)*

---

## 8. Testes de Integração e Unitários

- **`@chegar/game-engine` (`npm --workspace=packages/game-engine run test`):** **16/16 passando** (incluindo benchmark real com 85.185 palavras: construção em `251,7 ms`, BFS entre `0,02 ms` e `0,84 ms`).
- **`@chegar/api` (`npm --workspace=apps/api run test`):** **11/11 passando**:
  - `dictionary.test.ts`: 8/8
  - `api.test.ts`: 2/2 (rotas HTTP via `app.inject()`)
  - `prismaGameStore.test.ts`: 1/1 (contrato transacional de `PrismaGameStore` validado com mock estrutural)
- **Testes contra PostgreSQL real:** **Não executados** por bloqueio de autenticação `sspi` no PostgreSQL local e ausência de WSL/Docker.

---

## 9. Build Completo

Comando executado: `npm run build`  
Resultado: **Aprovado** (`@chegar/game-engine`, `@chegar/api` e `@chegar/web` compilados sem erros; bundle Vite gerado em `1.85s`).

---

## 10. Problemas Encontrados e Correções

1. **Race condition no re-sorteio E2E:** leitura imediata de `aria-label` antes da resposta da API; corrigido com `await expect(targetGroup).not.toHaveAttribute(...)`.
2. **Log 422 esperado no teste E2E de validação:** o Chromium registra `422` no console ao testar palavra de tamanho inválido (`SINOS`); ajustado o listener para validar ausência de `pageerror` e erros `>= 500`.
3. **Autenticação `sspi` no PostgreSQL local:** documentada sem alterar configurações globais do host.

---

## 11. Pendências e Limitações

- Validar `prisma db push`, `dictionary:import` e `PrismaGameStore` em ambiente Linux/Docker Compose (ou PostgreSQL configurado com `scram-sha-256`/`md5`).
- O teste de recuperação após reinicialização completa do processo da API depende da persistência ativa no PostgreSQL (validado no E2E via `page.reload()` + `GET /api/v1/games/:id` contra o processo ativo).

---

## 12. Próxima Etapa Recomendada

1. Subir o `infrastructure/docker-compose.yml` em ambiente com Docker funcional para validar `prisma db push`, carga do dicionário e `PrismaGameStore` contra o PostgreSQL 16 real.
2. Após aprovação, avançar para a **Fase 5 — Integração da IA (Gemini)**.
