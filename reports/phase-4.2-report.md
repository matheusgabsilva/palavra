# Relatório — Fase 4.2: Validação Definitiva do PostgreSQL

**Data:** 18/12/2026  
**Status:** Concluída com validação integral contra PostgreSQL 15.12 real

---

## 1. Resumo da Execução

A conexão real do Prisma com o PostgreSQL 15.12 local foi estabelecida com autenticação `scram-sha-256` para o usuário dedicado da aplicação, o schema Prisma foi aplicado, a base consolidada de `507.535` palavras foi importada para o banco, o `PrismaGameStore` foi validado contra o banco real (incluindo recuperação após reinicialização de instância), o fallback silencioso de memória foi protegido e a suíte E2E do Playwright foi aprovada em Desktop e Mobile contra o PostgreSQL real.

---

## 2. Configuração PostgreSQL e Método de Autenticação

- **Instância:** PostgreSQL 15.12 local (`postgresql-x64-15` em `127.0.0.1:5432`).
- **Banco de dados:** `chegar_na_palavra` com usuário dedicado da aplicação (`chegar`).
- **Método de autenticação utilizado:** **`scram-sha-256`** configurado em `pg_hba.conf` exclusivamente para o banco `chegar_na_palavra` e usuário `chegar` (`127.0.0.1/32` e `::1/128`), preservando todas as regras `sspi` administrativas existentes.
- **Segurança:** `.env` e `apps/api/.env` configurados localmente e ignorados pelo Git; `.env.example` atualizado sem credenciais reais.

---

## 3. Aplicação do Schema e Quantidade de Palavras Persistidas

- **`npx --workspace=apps/api prisma db push`:** executado com sucesso (`Your database is now in sync with your Prisma schema. Done in 201ms`).
- **Tabelas criadas e verificadas no schema `public`:** `Challenge`, `DictionaryImportRun`, `Game`, `GameMove`, `Word`.
- **Importação real (`npm --workspace=apps/api run dictionary:import`):**
  - `Persistido no PostgreSQL: true`
  - **Registros confirmados na tabela `Word` via `psql`:**
    - `approved`: **`499.077`**
    - `blocked`: **`8.458`**
    - **Total persistido:** **`507.535`** palavras.

---

## 4. Proteção do Fallback de Memória (`apps/api/src/server.ts`)

- **Produção (`NODE_ENV === 'production'`):** exige PostgreSQL obrigatório; se `DATABASE_URL` estiver ausente ou a conexão falhar, a API encerra com `process.exit(1)`.
- **Desenvolvimento (`NODE_ENV !== 'production'`):** só permite `InMemoryGameStore` quando `ALLOW_IN_MEMORY_FALLBACK=true` estiver explicitamente definido no ambiente.
- **Testes unitários:** continuam podendo injetar `InMemoryGameStore` diretamente via `buildApp({ graph, gameStore })`.

---

## 5. Testes Executados e Resultados

### A. Testes Reais contra PostgreSQL
- **`npm --workspace=apps/api run test:pg` (`tests/postgres.integration.test.ts`):** **1/1 passando (`263,7 ms`)**.
  - Validou contra o PostgreSQL real: criação de partida, ocultação de `optimalDistance` enquanto ativa, recuperação por ID, registro de jogada, desfazer, reiniciar, novas jogadas, desconexão do `PrismaClient` e criação de nova instância (`prisma2` simulando reinicialização da API), recuperação completa da escada (`['LADO', 'LIDO', 'LIGO']`), vitória com 3 estrelas (`optimalDistance: 3`), integridade entre `Challenge`, `Game` e `GameMove`, e limpeza dos dados de teste.

### B. Testes E2E em Navegador Real contra PostgreSQL Real
- **`npm run test:e2e` (`e2e/game-flow.spec.ts`):** **4/4 passando (`9.8s`)** sem interceptações HTTP simuladas:
  - `chromium-desktop` (2/2): fluxo completo (dificuldade, validação, sorteio, re-sorteio, jogada `SINO → SONO`, reload/recuperação via `GET /api/v1/games/:id`, desfazer, reiniciar, desistir) e partida completa com vitória (`LADO → LIDO → LIGO → FIGO`, 3 estrelas).
  - `chromium-mobile` (2/2): os mesmos dois fluxos aprovados em viewport móvel (`Pixel 5`).

### C. Testes Unitários e de Contrato (Memória / Mocks)
- **`@chegar/game-engine` (`npm --workspace=packages/game-engine run test`):** **16/16 passando** (inclui benchmark com `85.185` palavras em `271,4 ms` e BFS em `0,02–0,88 ms`).
- **`@chegar/api` (`npm --workspace=apps/api run test`):** **11/11 passando** (`dictionary.test.ts` 8/8, `api.test.ts` 2/2 com `InMemoryGameStore`, `prismaGameStore.test.ts` 1/1 com mock transacional).

### D. Build Completo
- **`npm run build`:** **aprovado** (`@chegar/game-engine`, `@chegar/api` e `@chegar/web` compilados sem erros).

---

## 6. Arquivos Alterados

- `apps/api/src/server.ts` (proteção de fallback em memória)
- `apps/api/package.json` (`start` com `--env-file=.env` e script `test:pg`)
- `apps/api/tests/postgres.integration.test.ts` (novo teste real contra PostgreSQL)
- `e2e/game-flow.spec.ts` (E2E sem interceptações simulando persistência, validado contra PostgreSQL real)
- `.env.example` (adicionada `ALLOW_IN_MEMORY_FALLBACK=false`)
- `reports/phase-4.2-report.md` (este relatório)

---

## 7. Pendências e Limitações

- Docker Compose local no Windows continua indisponível por `WSL_E_DISTRO_NOT_FOUND` (sem impacto na validação atual, pois o PostgreSQL 15.12 nativo foi validado diretamente).
- **Próxima etapa recomendada:** Fase 5 — Integração da IA (Gemini) como camada auxiliar de curadoria, mediante aprovação.
