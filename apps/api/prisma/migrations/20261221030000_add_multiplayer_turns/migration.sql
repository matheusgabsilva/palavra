-- Fase 14: Motor de partidas multiplayer por turnos (MultiplayerGame e RoomMove)
CREATE TABLE "MultiplayerGame" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "startWord" TEXT NOT NULL,
    "targetWord" TEXT NOT NULL,
    "optimalDistance" INTEGER,
    "maxJumps" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "result" TEXT,
    "turnOrder" TEXT[],
    "currentTurnIndex" INTEGER NOT NULL DEFAULT 0,
    "currentTurnPlayerId" TEXT NOT NULL,
    "turnVersion" INTEGER NOT NULL DEFAULT 1,
    "totalMoves" INTEGER NOT NULL DEFAULT 0,
    "winnerPlayerId" TEXT,
    "turnStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MultiplayerGame_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RoomMove" (
    "id" SERIAL NOT NULL,
    "gameId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "normalizedWord" TEXT NOT NULL,
    "moveNumber" INTEGER NOT NULL,
    "turnVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomMove_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MultiplayerGame_roomId_status_idx" ON "MultiplayerGame"("roomId", "status");
CREATE INDEX "MultiplayerGame_status_idx" ON "MultiplayerGame"("status");

CREATE UNIQUE INDEX "RoomMove_gameId_turnVersion_key" ON "RoomMove"("gameId", "turnVersion");
CREATE UNIQUE INDEX "RoomMove_gameId_moveNumber_key" ON "RoomMove"("gameId", "moveNumber");
CREATE INDEX "RoomMove_gameId_moveNumber_idx" ON "RoomMove"("gameId", "moveNumber");

ALTER TABLE "MultiplayerGame" ADD CONSTRAINT "MultiplayerGame_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MultiplayerGame" ADD CONSTRAINT "MultiplayerGame_winnerPlayerId_fkey" FOREIGN KEY ("winnerPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RoomMove" ADD CONSTRAINT "RoomMove_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "MultiplayerGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoomMove" ADD CONSTRAINT "RoomMove_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
