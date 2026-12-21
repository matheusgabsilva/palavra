-- Fase 12: Identidade persistente de jogadores (sem vínculo com partidas individuais nesta fase)
CREATE TABLE "Player" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "avatarId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Player_tokenHash_key" ON "Player"("tokenHash");
CREATE INDEX "Player_lastSeenAt_idx" ON "Player"("lastSeenAt");
