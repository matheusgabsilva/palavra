# Arquitetura Futura de Salas Multiplayer — Chegar na Palavra (Fases 13 e 14)

Este documento define a modelagem de dados, os contratos e as decisões arquiteturais para a evolução multiplayer do **Chegar na Palavra**, apoiando-se na identidade persistente de jogador (`Player`) implementada na Fase 12.

---

## 1. Princípios Arquiteturais

1. **Estado autoritativo no backend:** toda validação de jogada, avanço de turno, cálculo de vitória e controle de tempo ocorre exclusivamente no servidor usando `@chegar/game-engine`.
2. **Identidade persistente (`playerId`):** participantes são identificados por `Player.id` (autenticados via token criptográfico enviado pelo cliente), nunca por `socket.id`, IP ou sessão efêmera.
3. **Transporte recomendado (REST + SSE):**
   - **REST (`POST` / `GET` / `PATCH`)** para operações de ciclo de vida da sala e envio de jogadas.
   - **SSE (`GET /api/v1/rooms/:code/events`)** para transmissão em tempo real de atualizações de estado aos participantes.
   - **WebSocket** mantido como alternativa futura caso surjam modos com interação contínua de baixa latência.
4. **Controle de concorrência por versão (`turnVersion`):** toda jogada ou mudança de estado incrementa `turnVersion` atomicamente no PostgreSQL, evitando condições de corrida em turnos simultâneos ou reconexões.

---

## 2. Código da Sala, Convite e QR Code

- **Código de sala:** 5 caracteres alfanuméricos **não ambíguos**, utilizando o alfabeto de 32 símbolos `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (excluindo `0`, `O`, `1`, `I`).
- **Link de convite:** `/sala/:code` (ou `/?room=:code`), resolvido no frontend para entrar diretamente na sala após garantir que o jogador possui identidade `Player` ativa.
- **QR Code:** gerado localmente no frontend (SVG) a partir da URL canônica de convite, sem dependência de APIs externas.

---

## 3. Proposta de Modelagem Prisma (Fases 13 e 14)

```prisma
model Room {
  id              String       @id @default(uuid())
  code            String       @unique // 5 caracteres não ambíguos
  hostPlayerId    String
  hostPlayer      Player       @relation("HostedRooms", fields: [hostPlayerId], references: [id])
  difficulty      String       // facil | medio | dificil | expert
  mode            String       // turn_based | race (definido na Fase 13/14)
  status          String       @default("waiting") // waiting | active | finished | closed
  startWord       String?
  targetWord      String?
  optimalDistance Int?
  maxJumps        Int
  turnVersion     Int          @default(0)
  currentTurnIdx  Int          @default(0)
  maxPlayers      Int          @default(4)
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt
  finishedAt      DateTime?
  players         RoomPlayer[]
  moves           RoomMove[]

  @@index([status, createdAt])
}

model RoomPlayer {
  id          String   @id @default(uuid())
  roomId      String
  room        Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)
  playerId    String
  player      Player   @relation(fields: [playerId], references: [id])
  seatOrder   Int
  isHost      Boolean  @default(false)
  connected   Boolean  @default(true)
  jumpsUsed   Int      @default(0)
  finished    Boolean  @default(false)
  stars       Int?
  joinedAt    DateTime @default(now())
  lastPingAt  DateTime @default(now())

  @@unique([roomId, playerId])
  @@index([roomId, seatOrder])
}

model RoomMove {
  id          Int      @id @default(autoincrement())
  roomId      String
  room        Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)
  playerId    String
  player      Player   @relation(fields: [playerId], references: [id])
  turnVersion Int
  stepOrder   Int
  word        String
  createdAt   DateTime @default(now())

  @@unique([roomId, turnVersion])
  @@index([roomId, stepOrder])
}
```

---

## 4. Reconexão e Controle do Host

- **Host:** apenas o `hostPlayerId` pode alterar configurações da sala (`difficulty`, `maxPlayers`, desafio sorteado/personalizado) e iniciar ou reiniciar a partida.
- **Reconexão:** caso o jogador recarregue a página ou perca conexão SSE, o cliente envia o token persistente (`Authorization: Bearer <token>`), o servidor valida `Player.id` -> `RoomPlayer`, restaura `connected = true` e entrega o snapshot completo com `turnVersion` atual.
- **Privacidade:** `RoomPlayer` expõe apenas `player.id`, `player.nickname` e `player.avatarId` aos demais participantes; `tokenHash` nunca é selecionado ou trafegado.

---

## 5. Contratos Implementados na Fase 13 (Base para a Fase 14)

- **Endpoints REST:**
  - `POST /api/v1/rooms`: cria sala (`visibility`, `difficulty`, `maxPlayers` 2..8) e `RoomPlayer` (`role: 'host'`) em transação.
  - `POST /api/v1/rooms/join`: entra ou reconecta por código de 5 caracteres usando lock de linha PostgreSQL (`SELECT ... FOR UPDATE`) para impedir corrida na última vaga.
  - `GET /api/v1/rooms/:code`: retorna snapshot atual da sala.
  - `PATCH /api/v1/rooms/:code`: exclusivo do anfitrião (`403 FORBIDDEN_HOST_ONLY`), altera `difficulty`, `maxPlayers` (`>= activePlayerCount`) ou aciona `start_preparing` (`status = 'starting'`) / `cancel` (`status = 'cancelled'`).
  - `POST /api/v1/rooms/:code/leave`: marca participante como `left`; se for o anfitrião, transfere `hostPlayerId` e `role = 'host'` ao próximo participante conectado (ou cancela a sala se não restar ninguém).
- **Stream SSE:**
  - `GET /api/v1/rooms/:code/events`: autentica jogador e participação na sala, envia `room_snapshot` inicial, mantém heartbeat a cada `15s` e tolerância de reconexão de `15s` antes de emitir `player_disconnected`.
  - Eventos emitidos: `room_snapshot`, `player_joined`, `player_left`, `player_disconnected`, `player_reconnected`, `room_updated`, `host_changed`, `room_cancelled`.
- **Regras para a Fase 14:**
  - A Fase 14 deve iniciar a partida apenas a partir de salas em `waiting` ou `starting`, transicionando para `in_progress`, adicionando `RoomMove` com `turnVersion` e respeitando `Room.hostPlayerId` e `RoomPlayer.status`.

---

## 6. Motor de Partidas por Turnos Implementado (Fase 14)

- **Modelos Prisma:**
  - `MultiplayerGame` (`id`, `roomId`, `difficulty`, `startWord`, `targetWord`, `optimalDistance`, `maxJumps`, `status: active | paused | finished`, `result: won | no_winner`, `turnOrder[]`, `currentTurnIndex`, `currentTurnPlayerId`, `turnVersion`, `totalMoves`, `winnerPlayerId`, `turnStartedAt`, `startedAt`, `finishedAt`).
  - `RoomMove` (`id`, `gameId`, `playerId`, `word`, `normalizedWord`, `moveNumber`, `turnVersion`, constraint `@@unique([gameId, turnVersion])`).
- **Endpoints REST e SSE:**
  - `POST /api/v1/rooms/:code/start`: exclusivo do host, exige `>= 2` participantes todos `connected`, gera desafio único com `ChallengeGenerator.drawAutoChallenge` e inicia `MultiplayerGame` em transação.
  - `GET /api/v1/rooms/:code/game` e `GET /api/v1/games/:gameId`: retornam snapshot da partida apenas para participantes.
  - `POST /api/v1/games/:gameId/moves`: valida turno, `turnVersion`, regras do `validateMove` (`@chegar/game-engine`) e `maxJumps` sob lock `SELECT ... FOR UPDATE`. Jogadas inválidas não consomem turno.
  - `GET /api/v1/games/:gameId/events`: stream SSE com `game_snapshot`, `game_started`, `move_submitted`, `move_rejected` (individual), `turn_changed`, `game_won`, `game_finished`, `player_disconnected`, `player_reconnected` e heartbeat de `15s`.
- **Reconexão, Timeout de 60s e Recuperação após Restart:**
  - Se o jogador da vez desconectar, `MultiplayerSseHub` aguarda `60.000 ms` (`TURN_DISCONNECT_TIMEOUT_MS`) antes de passar o turno ao próximo conectado.
  - Se todos desconectarem, `MultiplayerGame.status` passa para `paused` e retoma para `active` quando algum participante reconectar.
  - No boot da API (`server.ts`), `recoverActiveTimers` consulta `MultiplayerGame` ativos com jogador da vez `disconnected` e agenda o tempo restante com base em `turnStartedAt`.
- **Limitação em múltiplas instâncias:** `RoomSseHub` e `MultiplayerSseHub` mantêm conexões SSE em memória de processo único (sem Redis nesta fase); para escalar horizontalmente além de 1 instância da API, será necessário adicionar sticky sessions ou barramento pub/sub.


