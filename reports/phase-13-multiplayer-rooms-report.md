# Relatório — Fase 13: Salas Multiplayer e Sistema de Convites

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Status:** Concluída (modelos `Room` e `RoomPlayer` + migration local, criação/entrada/saída transacionais com `FOR UPDATE`, convite por link e QR Code SVG local, lobby com SSE em tempo real, testes reais no PostgreSQL + SSE + Playwright com 2 contextos em Desktop e Mobile e build completo aprovados).

---

## 1. Resumo das Entregas

- **Modelagem e Migration Local (`apps/api/prisma/schema.prisma`):**
  - Modelos `Room` (`waiting | starting | in_progress | finished | cancelled`, `public | private`, `difficulty`, `maxPlayers`, `expiresAt`) e `RoomPlayer` (`host | player`, `connected | disconnected | left`, constraint `@@unique([roomId, playerId])`).
  - Migration `20261221020000_add_multiplayer_rooms` aplicada apenas no PostgreSQL local (`localhost:5432`).
- **Backend REST e SSE (`apps/api/src/modules/rooms/`):**
  - `roomTypes.ts`: código aleatório de 5 caracteres no alfabeto sem ambiguidade `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, validação de dificuldade, visibilidade e capacidade (`2..8`).
  - `roomStore.ts`: `PrismaRoomStore` com criação transacional, `SELECT ... FOR UPDATE` no `joinRoom` (prevenção de corrida na última vaga), transferência automática de anfitrião na saída ou cancelamento quando vazia, e `InMemoryRoomStore`.
  - `roomSseHub.ts`: SSE isolado por sala com `room_snapshot` inicial, heartbeat de `15s`, tolerância de reconexão de `15s` antes de `player_disconnected`, `player_reconnected`, `room_updated`, `host_changed` e fechamento automático em `room_cancelled`.
  - `roomRoutes.ts`: `POST /api/v1/rooms`, `POST /api/v1/rooms/join`, `GET /api/v1/rooms/:code`, `PATCH /api/v1/rooms/:code`, `POST /api/v1/rooms/:code/leave` e `GET /api/v1/rooms/:code/events`.
- **Frontend (`apps/web/src/`):**
  - `roomApi.ts`, `RoomQrCode.tsx` (QR Code SVG gerado localmente via `qrcode`, sem serviços externos e sem domínio fixo), `MultiplayerViews.tsx` (criação, entrada por código, lobby com participantes, avatares, presença, copiar/compartilhar convite e controles exclusivos do anfitrião) e roteamento `/room/:code` em `App.tsx`.

---

## 2. Testes Executados e Resultados Reais

- **`npm test`:**
  - `@chegar/game-engine`: **20/20** aprovados.
  - `@chegar/api`: **27/27** aprovados, incluindo `tests/rooms.test.ts`:
    - Ciclo completo no PostgreSQL real (`localhost:5432`), transferência de host, sala encerrada e reinicialização do `PrismaClient`.
    - Teste de concorrência real (`Promise.allSettled`) na última vaga confirmando 1 entrada aceita e 1 rejeitada (`ROOM_FULL`).
    - Teste HTTP SSE real validando `room_snapshot`, `player_joined`, isolamento entre salas, `room_updated`, `player_left` e `room_cancelled`.
- **`npx playwright test` (14/14 aprovados em `40,3s`):**
  - `e2e/rooms-flow.spec.ts` com **2 contextos independentes de navegador** (`Anfitriao_A` e `Convidado_B`) em **Desktop (`chromium-desktop`)** e **Mobile (`chromium-mobile`)**, validando criação de sala, QR Code, entrada por código, atualização SSE em tempo real, alteração de dificuldade pelo host, ausência de controles de host no participante, saída e encerramento da sala.
  - Todos os testes de `e2e/game-flow.spec.ts` e `e2e/admin-flow.spec.ts` também aprovados em Desktop e Mobile.
- **`npm run build`:** aprovado com código de saída `0` (`@chegar/game-engine`, `@chegar/api`, `@chegar/web`).

---

## 3. Documentação Atualizada

- `docs/multiplayer-rooms-architecture.md` atualizado com os contratos implementados na Fase 13 e diretrizes de transição para a Fase 14.

---

## 4. Confirmação de Preservação de Produção

Confirma-se explicitamente que:
- **Nenhuma** mecânica de turnos ou execução de partidas multiplayer foi implementada (reservado à Fase 14).
- O jogo individual, o `game-engine` e o dicionário permanecem intactos.
- **Nenhuma** migration foi aplicada na VPS ou banco de produção, e **nenhum** deploy foi executado.
