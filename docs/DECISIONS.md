# Decisões Técnicas e Pendências

## Decisões tomadas (Fase 0 e Fase 1)

1. **Monorepo com npm workspaces**: Separação limpa entre `apps/web`, `apps/api` e `packages/game-engine`.
2. **Testes do motor com `node:test`**: Node.js v24 suporta TypeScript nativamente (`--experimental-strip-types`), evitando frameworks de teste pesados na Fase 1.
3. **Tailwind CSS v4 + `@tailwindcss/vite`**: Configuração enxuta e moderna sem arquivos de configuração legados.
4. **Prisma ORM**: Modelagem enxuta (`Word`, `DictionaryImportRun`, `Challenge`, `Game`, `GameMove`, `WordCuration`, `ChallengeEvaluation`).
5. **IA Auxiliar (Fase 5)**: SDK oficial `@google/genai` encapsulado atrás de `AiProvider`, com modelo configurável via `GEMINI_MODEL`, validação determinística de JSON e endpoints administrativos protegidos por `ADMIN_API_KEY`.

## Pendências que exigem aprovação

1. **Fonte e licença do dicionário (Fase 2)**:
   - *Recomendação*: Utilizar **IME-USP `br-utf8.txt` (CC BY)** como base inicial de vocabulário validado, ou **VERO / Hunspell pt-BR (MPL / LGPL v3)** para cobertura ampla de formas flexionadas. Ambos permitem uso comercial e redistribuição mediante cumprimento dos termos da licença.
2. **Faixas de distância ótima por dificuldade**: Calibrar após importação e medição do grafo do dicionário real.
3. **Política lexical**: Definir lista de bloqueio (palavras ofensivas, regionalismos, flexões raras).
4. **Infraestrutura definitiva e domínio**: Definir VPS e subdomínio antes da Fase 8.
5. **Docker local**: Ambiente de desenvolvimento atual (Windows) retornou `WSL_E_DISTRO_NOT_FOUND` ao invocar `docker`; validar Docker Compose em ambiente Linux/WSL antes da Fase 8.
