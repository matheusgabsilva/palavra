# Chegar na Palavra

Jogo web de **escada de palavras** (*word ladder*) em português brasileiro.

## Visão geral

O jogador escolhe uma dificuldade, digita uma palavra inicial, sorteia uma palavra-alvo compatível e precisa transformar a primeira na segunda trocando **exatamente uma letra por jogada**, formando palavras reais em português dentro do limite de saltos.

## Estrutura do repositório

- `apps/web`: Frontend em React, TypeScript, Vite e Tailwind CSS.
- `apps/api`: Backend em Node.js, TypeScript, Fastify e Prisma (PostgreSQL).
- `packages/game-engine`: Motor de regras determinístico, normalização e configurações de dificuldade.
- `infrastructure/`: Arquivos Docker Compose para execução e implantação.
- `docs/`: Documentação de arquitetura, decisões técnicas e implantação.
- `reports/`: Relatórios de entrega de cada fase.

## Executando localmente

1. Copie `.env.example` para `.env`.
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Execute os testes do motor e do dicionário:
   ```bash
   npm --workspace=packages/game-engine run test
   npm --workspace=apps/api run test
   ```
4. Execute a importação lexical (após configurar `.env` e PostgreSQL):
   ```bash
   npm --workspace=apps/api run dictionary:import
   ```
5. Inicie o backend e o frontend em terminais separados:
   ```bash
   npm run dev:api
   npm run dev:web
   ```

## Documentos de referência

- [descritivo-jogo-chegar-na-palavra.md](descritivo-jogo-chegar-na-palavra.md) e [escopo-completo-chegar-na-palavra.md](escopo-completo-chegar-na-palavra.md) (documentos originais preservados).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Arquitetura e endpoints.
- [docs/DICTIONARY.md](docs/DICTIONARY.md) — Fontes lexicais e importação.
- [docs/AI_INTEGRATION.md](docs/AI_INTEGRATION.md) — Integração auxiliar com Google Gemini.
