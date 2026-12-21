# Fase 8 — Auditoria Comparativa: Chegar na Palavra x Quem Sou Eu?

**Data:** 21/12/2026  
**Escopo:** Auditoria exclusivamente analítica (nenhum arquivo de código, banco, dependência ou Git foi alterado).  
**Projetos analisados:**
- **Chegar na Palavra:** `D:\Palavras`
- **Quem Sou Eu? (referência):** `https://github.com/matheusgabsilva/quem-sou-eu` (clonado em diretório temporário isolado)

---

## 1. Auditoria do Repositório `Quem Sou Eu?`

### 1.1 Visão Geral e Stack
- Aplicação monolítica Node.js ESM (`server.js`), sem TypeScript, sem framework frontend (Vanilla JS em `public/js/`) e **sem banco de dados** (tudo em memória).
- Dependências de produção (`package.json`): `socket.io` (`^4.8.1`) e `qrcode` (`^1.5.4`).

### 1.2 Classificação das Funcionalidades (Baseada no Código Real)

| Funcionalidade | Classificação | Evidência no Código |
|---|---|---|
| Criação de salas com código curto (5 chars sem ambíguos) | **Implementada e funcional** | `lib/server-utils.js:4-11` (`makeCode`), `lib/game-manager.js:14-74` (`createRoom`) |
| Link de convite + QR Code dinâmico (`/api/qr`) | **Implementada e funcional** | `server.js:79-100`, `public/js/ui-render.js` (`getShareUrl`, `isPrivateOrLocalHost`) |
| Lobby com configurações de sala (Host-only) | **Implementada e funcional** | `lib/game-manager.js:211-227` (`updateSettings`), `lib/socket-handler.js:81-95` |
| Turnos estritos e máquina de estados (`turnSeq`, `openTransition`) | **Implementada e funcional** | `lib/game-manager.js:51-52`, `lib/game-manager.js:175-205` |
| Snapshot personalizado por jogador (`getRoomStateForPlayer`) | **Implementada e funcional** | `lib/game-manager.js:1103-1167` (oculta segredo como `"???"` para o próprio jogador) |
| Comunicação em tempo real via Socket.IO + chat + reações | **Implementada e funcional** | `lib/socket-handler.js:20-268`, `public/js/socket.js:6-98` |
| Feedback visual/sonoro (toasts, confete, áudio, tutorial modal) | **Implementada e funcional** | `public/js/audio.js`, `public/js/ui-render.js` (`TUTORIAL_RULES`, `openTutorialModal`) |
| Identificação persistente de jogadores | **Não implementada** | Usa `socket.id` efêmero (`lib/game-manager.js:10,55,114`) |
| Reconexão real após reload/desconexão | **Implementada parcialmente** | `public/js/socket.js:18-23` tenta reconectar o socket e `lib/game-manager.js:88-96` checa `p.id === socketId`, porém `handleDisconnect` (`lib/game-manager.js:132-156`) **remove** imediatamente o jogador da sala e deleta a sala se ficar vazia |
| Persistência de histórico / banco de dados | **Não implementada** | `room.chatMessages` limitado a 100 itens em RAM (`lib/game-manager.js:906`); ao reiniciar `server.js`, todas as salas somem |
| Testes automatizados | **Implementada e funcional** | `test/queue-and-scoring.test.js` (1.979 linhas com `node:test`, `mock.timers` e `socket.io-client`) |

---

## 2. Auditoria do `Chegar na Palavra` (`D:\Palavras`)

- **Motor puro (`packages/game-engine`):** `WordGraph` com buckets de curinga, `findShortestPath` (BFS), `ChallengeGenerator` com cache LRU, `validateMove`, `createGameState`, `submitMove`, `undoMove`, `restartGame`, `abandonGame` e `calculateStars`.
- **API autoritativa (`apps/api`):** Fastify + TypeScript + PostgreSQL + Prisma (`Word`, `WordCuration`, `Challenge`, `ChallengeEvaluation`, `Game`, `GameMove`, `DictionaryImportRun`, `AdminAuditLog`).
- **Estado e recuperação:** `PrismaGameStore` persiste partidas e jogadas em `$transaction`, ocultando `optimalDistance` até `won`/`lost`. O frontend (`apps/web/src/App.tsx`) recupera a partida via `?game=<id>` (`GET /api/v1/games/:id`).
- **Autenticação:** apenas administrativa (`apps/api/src/modules/ai/adminAuth.ts`, cookie `HttpOnly`). Não há ainda identificação de jogadores nem conceito de sala/turnos entre múltiplos jogadores.
- **Testes e Infra:** 16 testes no `game-engine`, 19 na `api`, 3 de integração PostgreSQL real, 6 E2E Playwright (Desktop + Mobile), Dockerfiles multi-stage e scripts de backup/restauração validados.

---

## 3. Matriz Comparativa

| Funcionalidade | Quem Sou Eu? | Chegar na Palavra | Possibilidade de Reaproveitamento | Recomendação |
|---|---|---|---|---|
| **Salas** | Em memória (`Map` em `lib/game-manager.js:9`), código de 5 chars (`lib/server-utils.js:4-11`) | Não possui (`Game` individual em `schema.prisma`) | **Alta (conceito e gerador de código)** | Reaproveitar padrão de código curto sem caracteres ambíguos + tabela `Room` no PostgreSQL |
| **Jogadores** | Efêmero por `socket.id` (`lib/game-manager.js:55,114`), nome/avatar no `localStorage` (`public/js/state.js:35-36`) | Sem cadastro; partida anônima | **Média (nome/avatar local)** | Criar `playerToken` persistente (`sessionStorage`/cookie) + tabela `RoomPlayer` (não usar `socket.id` como ID!) |
| **Sessões** | Apenas sessão Socket.IO | Sessão admin via cookie `HttpOnly` (`adminAuth.ts`) | **Alta** | Estender padrão de token seguro no backend para identificar jogadores na sala |
| **Turnos** | Estritos com `activePlayerId` e `turnSeq` (`lib/game-manager.js:41,51`) | Jogada única do jogador | **Alta (padrão de validação)** | Validar `currentTurnPlayerId === playerToken` no backend com `turnSeq`/versão otimista |
| **Sincronização** | Push via Socket.IO `room_state_update` (`lib/game-manager.js:1170-1177`) | Request/Response REST (`apps/web/src/services/api.ts`) | **Média** | Usar **SSE + REST** (ou `@fastify/websocket` se houver timer real) — ver Seção 5 |
| **Estado compartilhado** | `getRoomStateForPlayer` filtra segredos (`lib/game-manager.js:1103-1167`) | `toPublicGameView` oculta `optimalDistance` (`gameStore.ts:52-65`) | **Alta (já alinhados)** | Manter `toPublicRoomView` no backend ocultando `optimalDistance` até o fim |
| **Reconexão** | Parcial (remove jogador em `handleDisconnect`, `lib/game-manager.js:132-156`) | Real por URL `?game=<id>` + `GET /api/v1/games/:id` | **Superior no Chegar** | Manter recuperação via PostgreSQL + `?room=<code >` + `playerToken` (sem remover jogador em queda momentânea!) |
| **Histórico** | Em RAM (últimas 100 msgs em `room.chatMessages`) | Persistido no PostgreSQL (`GameMove`) | **Superior no Chegar** | Persistir `RoomMove` / `GameMove` no PostgreSQL com `playerId` |
| **Encerramento** | Vitória por pontuação de rodada / saída de todos | `won` (alvo), `lost` (limite saltos), `abandoned` | **Alta** | Definir vitória multiplayer (ex.: quem alcançar o alvo primeiro ou menor número de saltos / desempate) |
| **Interface** | Vanilla JS, toasts, áudio, confete, QR Code, tutorial modal | React + Tailwind v4, tema claro/escuro, `WordTiles` | **Alta (UX/ideias)** | Portar para React: modal de tutorial (`?`), link/QR Code de convite, toasts e indicador de turno |
| **Testes** | `node:test` + `socket.io-client` (`test/queue-and-scoring.test.js`) | `node:test` + PostgreSQL real + Playwright E2E | **Superior no Chegar** | Manter Playwright com 2 contextos de navegador (`browser.newContext()`) testando 2 jogadores reais |

---

## 4. Oportunidades Adicionais de Melhoria (Custo x Benefício)

1. **Modal de Tutorial Rápido (`?`) na Tela Inicial:**
   - *Origem:* `TUTORIAL_RULES` e `openTutorialModal` em `quem-sou-eu/public/js/ui-render.js`.
   - *Benefício:* reduz abandono de novos jogadores explicando a regra de "1 letra por vez" e exemplos (`SINO → FOME`) em 1 clique.
   - *Custo:* **Baixo** (1 componente modal em React).
2. **Convite por Código Curto + Link Copiável + QR Code SVG:**
   - *Origem:* `makeCode()` (`lib/server-utils.js`) e `GET /api/qr` (`server.js:79-100`).
   - *Benefício:* facilita muito jogar em dupla presencial (desktop + celular no mesmo ambiente).
   - *Custo:* **Baixo** (biblioteca `qrcode` ou geração SVG leve no backend/frontend).
3. **Sistema de Toast Não-Intrusivo e Som Opcional:**
   - *Origem:* `showToast` (`ui-render.js`) e `audio.js` com toggle em `localStorage`.
   - *Benefício:* feedback imediato ao validar jogada, passar turno ou vencer, sem poluir o layout.
   - *Custo:* **Baixo**.
4. **Identificação Leve por Apelido + Avatar Local:**
   - *Origem:* `saveLocalPlayer` em `public/js/state.js:58-63`.
   - *Benefício:* personaliza a partida multiplayer sem exigir cadastro/login obrigatório na primeira versão.
   - *Custo:* **Baixo**.

---

## 5. Proposta de Arquitetura Multiplayer (2 Jogadores por Turnos)

### 5.1 WebSocket vs SSE + REST
- **Avaliação técnica:** No `Quem Sou Eu?`, `Socket.IO` era necessário porque havia chat contínuo, reações rápidas e tick de cronômetro segundo a segundo. No `Chegar na Palavra`, o multiplayer proposto é **2 pessoas por sala em partidas por turnos**, sem chat livre e com estado autoritativo no PostgreSQL.
- **Recomendação:** **REST (`POST`) + SSE (`GET /api/v1/rooms/:code/events`)** (com polling de fallback opcional):
  - Todas as mutações (`create`, `join`, `validate-start`, `draw`, `start`, `move`, `abandon`) continuam sendo requisições HTTP `POST` transacionais no Fastify + Prisma, protegidas contra condições de corrida via `turnVersion` (controle otimista) e validação `currentTurnPlayerId === playerId`.
  - O servidor emite eventos SSE (`room_state_update`) para os dois navegadores conectados à sala sempre que houver mudança de estado.
  - **Vantagens:** `EventSource` nativo do navegador tem reconexão automática; zero configuração extra de WebSocket Upgrade no Nginx/Cloudflare Tunnel; reaproveita 100% dos middlewares, rate limit e validações REST já existentes. *(Caso no futuro entre modo "Contra o relógio" com cronômetro em tempo real ou chat, pode-se evoluir para `@fastify/websocket`.)*

### 5.2 Modelo de Dados e Fluxo
- **Novas entidades Prisma:**
  - `Room`: `id`, `code` (5 chars únicos, sem ambíguos), `status` (`waiting` | `preparing` | `playing` | `finished` | `abandoned`), `difficulty`, `startWord`, `targetWord`, `optimalDistance`, `maxJumps`, `currentTurnPlayerId`, `winnerPlayerId`, `turnVersion` (int), `createdAt`, `updatedAt`.
  - `RoomPlayer`: `id`, `roomId`, `playerToken` (UUID secreto armazenado no cliente para reconexão segura), `displayName`, `avatar`, `seatOrder` (1 ou 2), `connected` (boolean), `lastSeenAt`.
  - `RoomMove`: `id`, `roomId`, `playerId`, `stepOrder`, `word`, `createdAt`.
- **Reconexão e Abandono:**
  - Ao contrário do `quem-sou-eu`, **nunca remover** o jogador da sala em queda de conexão! Apenas marcar `connected = false` e permitir que ele retome automaticamente via `?room=CODE` + `playerToken`.
  - Encerramento por abandono explícito (`POST /abandon`) ou vitória ao alcançar `targetWord`.

---

## 6. Roadmap Consolidado e Revisado

| Fase | Objetivo | Funcionalidades / Escopo | Dependências | Módulos Envolvidos | Critérios de Aceite | Testes Necessários | Riscos | Complexidade |
|---|---|---|---|---|---|---|---|---|
| **1. Auditoria Comparativa** | Mapear reaproveitamento e arquitetura multiplayer | Auditoria de ambos os projetos e este relatório | Nenhuma | `reports/phase-8-comparative-audit.md` | Relatório completo com evidências reais | N/A (somente leitura) | Confundir docs com código (mitigado) | **Baixa** |
| **2. Qualidade Lexical** | Melhorar cobertura e naturalidade do dicionário | Expandir/revisar verbos conjugados (VERO/Hunspell `.aff`) e aplicar curadoria/blocklist inicial | Fase 2 concluída | `apps/api/src/modules/dictionary/`, `dictionary/config/blocklist.txt` | Verbos comuns (`SOMO`, `SOME`, `COME`, `LIGO`) e palavras cotidianas aprovados; redução de ruído raro | Testes de importação e cobertura lexical | Quebrar compatibilidade de palavras já gravadas | **Média** |
| **3. Balanceamento das Dificuldades** | Calibrar distâncias ótimas e familiaridade por nível | Medir conectividade real do grafo (4–7 letras), configurar `minDistance`/`maxDistance` por dificuldade no `game-engine` | Fase 2 lexical | `packages/game-engine/src/config/difficulties.ts`, `challengeGenerator.ts` | Desafios Fáceis não sorteiam palavras obscuras; distância mínima calibrada | Testes de distribuição e conectividade por nível | Palavras com poucos vizinhos ficarem sem destino | **Média** |
| **4. Melhorias de Interface** | Elevar UX do jogo solo com aprendizados do `quem-sou-eu` | Modal de Tutorial (`?`), toasts não-intrusivos, toggle de som opcional, polimento mobile | Fases 2 e 3 (independente) | `apps/web/src/components/`, `apps/web/src/App.tsx` | Novo jogador entende regras no modal `?`; zero regressão no fluxo atual | Playwright E2E Desktop/Mobile | Poluição visual (mitigar mantendo design limpo) | **Baixa** |
| **5. Preparação Arquitetural** | Preparar identificação leve de jogador e contratos compartilhados | `playerToken` persistente no navegador, apelido/avatar local, refatoração de tipos compartilhados | Nenhuma | `packages/game-engine`, `apps/web/src/services/` | Cliente mantém identidade estável entre reloads sem exigir login | Testes unitários de sessão local | Conflito de abas no mesmo navegador | **Baixa** |
| **6. Salas e Jogadores** | Criar e gerenciar salas de 2 jogadores com convite | Modelos `Room` e `RoomPlayer`, código de 5 chars, link de convite, QR Code, lobby de espera | Fase 5 (Prep.) | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/rooms/`, `apps/web` | 2 jogadores entram na mesma sala por código/link e visualizam o lobby | Testes PostgreSQL + API `inject()` | Limite de salas órfãs no banco (adicionar expiração) | **Média** |
| **7. Multiplayer por Turnos** | Partida autoritativa por turnos com sincronização em tempo real | SSE (`events`) + REST (`move`, `abandon`), bloqueio fora do turno, `turnVersion` otimista, placar/vitória | Fase 6 (Salas) | `apps/api/src/modules/rooms/`, `apps/web/src/features/multiplayer/` | Jogada de A aparece imediatamente em B; jogada fora do turno retorna `409/403` | Testes de concorrência + Playwright com 2 contextos | Proxy/Nginx bufferizando SSE (`X-Accel-Buffering: no`) | **Alta** |
| **8. Reconexão, Estabilidade e Homologação** | Garantir resiliência e validar em produção/VPS | Retomada após reload/queda de rede, tratamento de abandono, testes E2E 2-browsers, deploy VPS | Fase 7 | `apps/api`, `apps/web`, `apps/web/nginx.conf`, `e2e/` | Jogador fecha e reabre aba e retoma turno exato; build e E2E 100% aprovados | Playwright multi-contexto + teste em VPS | Queda simultânea ou timeout de abandono | **Média** |

---

**Conclusão da Auditoria:** O `Chegar na Palavra` possui base técnica muito mais sólida que o `Quem Sou Eu?` (TypeScript, monorepo, motor isolado, PostgreSQL/Prisma, segurança e E2E). Do `Quem Sou Eu?`, recomenda-se aproveitar principalmente os padrões de **código curto de sala + QR Code**, **turnos estritos com snapshot filtrado**, **modal de tutorial**, **toasts** e **áudio opcional**, evitando copiar o armazenamento em memória e o acoplamento a `socket.id` que impedem reconexão real.
