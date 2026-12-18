-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Word" (
    "id" SERIAL NOT NULL,
    "canonical" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "length" INTEGER NOT NULL,
    "primarySource" TEXT NOT NULL,
    "sources" TEXT[],
    "sourceVersion" TEXT,
    "grammatical" TEXT,
    "frequency" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "blockReason" TEXT,
    "isProperNoun" BOOLEAN NOT NULL DEFAULT false,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Word_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WordCuration" (
    "id" SERIAL NOT NULL,
    "wordId" INTEGER NOT NULL,
    "definition" TEXT,
    "meaningPtBr" TEXT,
    "familiarity" INTEGER,
    "category" TEXT NOT NULL,
    "rationale" TEXT,
    "notes" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "reviewStatus" TEXT NOT NULL DEFAULT 'pending_review',
    "uncertain" BOOLEAN NOT NULL DEFAULT false,
    "promptTokens" INTEGER,
    "outputTokens" INTEGER,
    "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WordCuration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeEvaluation" (
    "id" SERIAL NOT NULL,
    "difficulty" TEXT NOT NULL,
    "startWord" TEXT NOT NULL,
    "targetWord" TEXT NOT NULL,
    "optimalDistance" INTEGER NOT NULL,
    "familiarityScore" INTEGER,
    "obscurityRisk" TEXT NOT NULL,
    "frustrationRisk" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "rationale" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "reviewStatus" TEXT NOT NULL DEFAULT 'pending_review',
    "promptTokens" INTEGER,
    "outputTokens" INTEGER,
    "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChallengeEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" SERIAL NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "detailsJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DictionaryImportRun" (
    "id" SERIAL NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "totalRawEntries" INTEGER NOT NULL,
    "totalImported" INTEGER NOT NULL,
    "totalDuplicates" INTEGER NOT NULL,
    "totalDiscarded" INTEGER NOT NULL,
    "discardBreakdownJson" TEXT NOT NULL,
    "lengthDistributionJson" TEXT NOT NULL,
    "sourcesSummaryJson" TEXT NOT NULL,

    CONSTRAINT "DictionaryImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" SERIAL NOT NULL,
    "difficulty" TEXT NOT NULL,
    "startWord" TEXT NOT NULL,
    "targetWord" TEXT NOT NULL,
    "optimalDistance" INTEGER NOT NULL,
    "maxJumps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL,
    "challengeId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "jumpsUsed" INTEGER NOT NULL DEFAULT 0,
    "stars" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameMove" (
    "id" SERIAL NOT NULL,
    "gameId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "word" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameMove_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Word_canonical_key" ON "Word"("canonical");

-- CreateIndex
CREATE INDEX "Word_length_normalized_idx" ON "Word"("length", "normalized");

-- CreateIndex
CREATE INDEX "Word_normalized_idx" ON "Word"("normalized");

-- CreateIndex
CREATE INDEX "Word_status_length_idx" ON "Word"("status", "length");

-- CreateIndex
CREATE UNIQUE INDEX "WordCuration_wordId_key" ON "WordCuration"("wordId");

-- CreateIndex
CREATE INDEX "WordCuration_reviewStatus_idx" ON "WordCuration"("reviewStatus");

-- CreateIndex
CREATE INDEX "WordCuration_category_idx" ON "WordCuration"("category");

-- CreateIndex
CREATE INDEX "ChallengeEvaluation_recommendation_idx" ON "ChallengeEvaluation"("recommendation");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeEvaluation_difficulty_startWord_targetWord_key" ON "ChallengeEvaluation"("difficulty", "startWord", "targetWord");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "Challenge_difficulty_startWord_idx" ON "Challenge"("difficulty", "startWord");

-- CreateIndex
CREATE UNIQUE INDEX "GameMove_gameId_stepOrder_key" ON "GameMove"("gameId", "stepOrder");

-- AddForeignKey
ALTER TABLE "WordCuration" ADD CONSTRAINT "WordCuration_wordId_fkey" FOREIGN KEY ("wordId") REFERENCES "Word"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameMove" ADD CONSTRAINT "GameMove_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

