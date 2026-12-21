-- AlterTable: Add seriesFormat to Room
ALTER TABLE "Room" ADD COLUMN "seriesFormat" TEXT NOT NULL DEFAULT 'best_of_3';

-- CreateTable: MultiplayerSeries
CREATE TABLE "MultiplayerSeries" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "targetWins" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "winnerPlayerId" TEXT,
    "currentRoundNumber" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MultiplayerSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable: MultiplayerSeriesScore
CREATE TABLE "MultiplayerSeriesScore" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MultiplayerSeriesScore_pkey" PRIMARY KEY ("id")
);

-- AlterTable: Link MultiplayerGame to MultiplayerSeries and add roundNumber
ALTER TABLE "MultiplayerGame" ADD COLUMN "seriesId" TEXT;
ALTER TABLE "MultiplayerGame" ADD COLUMN "roundNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "MultiplayerSeries_roomId_status_idx" ON "MultiplayerSeries"("roomId", "status");
CREATE INDEX "MultiplayerSeries_roomId_startedAt_idx" ON "MultiplayerSeries"("roomId", "startedAt");
CREATE UNIQUE INDEX "MultiplayerSeries_one_active_per_room_idx" ON "MultiplayerSeries"("roomId") WHERE "status" = 'in_progress';

CREATE UNIQUE INDEX "MultiplayerSeriesScore_seriesId_playerId_key" ON "MultiplayerSeriesScore"("seriesId", "playerId");
CREATE INDEX "MultiplayerSeriesScore_seriesId_wins_idx" ON "MultiplayerSeriesScore"("seriesId", "wins");

CREATE UNIQUE INDEX "MultiplayerGame_seriesId_roundNumber_key" ON "MultiplayerGame"("seriesId", "roundNumber");
CREATE INDEX "MultiplayerGame_seriesId_roundNumber_idx" ON "MultiplayerGame"("seriesId", "roundNumber");
CREATE UNIQUE INDEX "MultiplayerGame_one_active_per_series_idx" ON "MultiplayerGame"("seriesId") WHERE "status" IN ('active', 'paused') AND "seriesId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "MultiplayerSeries" ADD CONSTRAINT "MultiplayerSeries_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MultiplayerSeries" ADD CONSTRAINT "MultiplayerSeries_winnerPlayerId_fkey" FOREIGN KEY ("winnerPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MultiplayerSeriesScore" ADD CONSTRAINT "MultiplayerSeriesScore_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "MultiplayerSeries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MultiplayerSeriesScore" ADD CONSTRAINT "MultiplayerSeriesScore_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MultiplayerGame" ADD CONSTRAINT "MultiplayerGame_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "MultiplayerSeries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
