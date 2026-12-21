-- AlterTable: Add duelMode and duelTargetScore to Room
ALTER TABLE "Room" ADD COLUMN "duelMode" TEXT NOT NULL DEFAULT 'classic';
ALTER TABLE "Room" ADD COLUMN "duelTargetScore" INTEGER NOT NULL DEFAULT 2000;

-- CreateTable: DuelMatch
CREATE TABLE "DuelMatch" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'classic',
    "targetScore" INTEGER NOT NULL DEFAULT 2000,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "winnerPlayerId" TEXT,
    "currentRoundNumber" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DuelMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DuelPlayerScore
CREATE TABLE "DuelPlayerScore" (
    "id" TEXT NOT NULL,
    "duelId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "roundsCompleted" INTEGER NOT NULL DEFAULT 0,
    "roundsWon" INTEGER NOT NULL DEFAULT 0,
    "bestRoundScore" INTEGER NOT NULL DEFAULT 0,
    "totalInvalidAttempts" INTEGER NOT NULL DEFAULT 0,
    "totalSolveTimeMs" INTEGER NOT NULL DEFAULT 0,
    "fastestSolveMs" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DuelPlayerScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DuelRound
CREATE TABLE "DuelRound" (
    "id" TEXT NOT NULL,
    "duelId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "difficulty" TEXT NOT NULL,
    "startWord" TEXT NOT NULL,
    "targetWord" TEXT NOT NULL,
    "optimalDistance" INTEGER,
    "maxJumps" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "durationSeconds" INTEGER NOT NULL DEFAULT 60,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DuelRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DuelRoundPlayerState
CREATE TABLE "DuelRoundPlayerState" (
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "ladder" TEXT[],
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "invalidAttempts" INTEGER NOT NULL DEFAULT 0,
    "validMoves" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'playing',
    "earnedPoints" INTEGER NOT NULL DEFAULT 0,
    "remainingSeconds" INTEGER,
    "solveTimeMs" INTEGER,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DuelRoundPlayerState_pkey" PRIMARY KEY ("id")
);

-- CreateTable: PlayerDuelStats
CREATE TABLE "PlayerDuelStats" (
    "playerId" TEXT NOT NULL,
    "matchesPlayed" INTEGER NOT NULL DEFAULT 0,
    "matchesWon" INTEGER NOT NULL DEFAULT 0,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "challengesPlayed" INTEGER NOT NULL DEFAULT 0,
    "challengesSolved" INTEGER NOT NULL DEFAULT 0,
    "bestChallengeScore" INTEGER NOT NULL DEFAULT 0,
    "totalSolveTimeMs" INTEGER NOT NULL DEFAULT 0,
    "fastestSolveMs" INTEGER,
    "totalInvalidAttempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerDuelStats_pkey" PRIMARY KEY ("playerId")
);

-- CreateIndex
CREATE INDEX "DuelMatch_roomId_status_idx" ON "DuelMatch"("roomId", "status");
CREATE INDEX "DuelMatch_roomId_startedAt_idx" ON "DuelMatch"("roomId", "startedAt");
CREATE UNIQUE INDEX "DuelMatch_one_active_per_room_idx" ON "DuelMatch"("roomId") WHERE "status" = 'in_progress';

CREATE UNIQUE INDEX "DuelPlayerScore_duelId_playerId_key" ON "DuelPlayerScore"("duelId", "playerId");
CREATE INDEX "DuelPlayerScore_duelId_totalScore_idx" ON "DuelPlayerScore"("duelId", "totalScore");

CREATE UNIQUE INDEX "DuelRound_duelId_roundNumber_key" ON "DuelRound"("duelId", "roundNumber");
CREATE INDEX "DuelRound_duelId_status_idx" ON "DuelRound"("duelId", "status");
CREATE INDEX "DuelRound_status_endsAt_idx" ON "DuelRound"("status", "endsAt");
CREATE UNIQUE INDEX "DuelRound_one_active_per_duel_idx" ON "DuelRound"("duelId") WHERE "status" = 'active';

CREATE UNIQUE INDEX "DuelRoundPlayerState_roundId_playerId_key" ON "DuelRoundPlayerState"("roundId", "playerId");
CREATE INDEX "DuelRoundPlayerState_roundId_status_idx" ON "DuelRoundPlayerState"("roundId", "status");

-- AddForeignKey
ALTER TABLE "DuelMatch" ADD CONSTRAINT "DuelMatch_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelMatch" ADD CONSTRAINT "DuelMatch_winnerPlayerId_fkey" FOREIGN KEY ("winnerPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DuelPlayerScore" ADD CONSTRAINT "DuelPlayerScore_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "DuelMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelPlayerScore" ADD CONSTRAINT "DuelPlayerScore_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DuelRound" ADD CONSTRAINT "DuelRound_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "DuelMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelRoundPlayerState" ADD CONSTRAINT "DuelRoundPlayerState_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "DuelRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuelRoundPlayerState" ADD CONSTRAINT "DuelRoundPlayerState_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlayerDuelStats" ADD CONSTRAINT "PlayerDuelStats_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
