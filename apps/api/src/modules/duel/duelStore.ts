import type { PrismaClient } from '@prisma/client';
import {
  calculateDuelScore,
  ChallengeGenerator,
  DIFFICULTIES,
  DUEL_ROUND_DURATION_SECONDS,
  DUEL_TARGET_MODES,
  isValidDuelTargetMode,
  normalizeWord,
  validateMove,
  WordGraph,
  type DifficultyId,
  type DuelTargetMode,
  type GameState,
} from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import type { RoomPlayerRole, RoomPlayerStatus } from '../rooms/roomTypes.js';
import {
  DuelDomainError,
  type DuelMatchStatus,
  type DuelPlayerRoundStatus,
  type DuelRoundStatus,
  type PublicDuelMatch,
  type PublicDuelParticipantScore,
  type PublicDuelRound,
  type PublicDuelRoundHistoryItem,
  type PublicPlayerDuelStats,
} from './duelTypes.js';

export interface StartDuelInput {
  roomCode: string;
  hostPlayerId: string;
  generator: ChallengeGenerator;
  graph: WordGraph;
  roundDurationSeconds?: number;
}

export interface SubmitDuelMoveInput {
  duelId: string;
  playerId: string;
  word: string;
  graph: WordGraph;
  now?: Date;
}

export interface SubmitDuelMoveResult {
  outcome: 'moved' | 'invalid_move' | 'solved' | 'round_expired';
  duel: PublicDuelMatch;
  earnedPoints?: number;
  errorCode?: string;
  message?: string;
  roundFinished: boolean;
  duelFinished: boolean;
}

export interface ActiveDuelRoundRecoveryItem {
  duelId: string;
  roundId: string;
  endsAt: Date;
}

export interface PendingNextRoundRecoveryItem {
  duelId: string;
}

function drawChallengeForDuel(
  generator: ChallengeGenerator,
  graph: WordGraph,
  difficulty: DifficultyId,
  usedPairs: Array<{ startWord: string; targetWord: string }>
): { startWord: string; targetWord: string; optimalDistance: number | null; maxJumps: number } {
  const minPreferredDist = difficulty === 'facil' ? 3 : 2;
  let fallbackCandidate: {
    startWord: string;
    targetWord: string;
    optimalDistance: number | null;
    maxJumps: number;
  } | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const auto = generator.drawAutoChallenge(difficulty);
    if (!auto) continue;

    const alreadyUsed = usedPairs.some(
      (p) => p.startWord === auto.startWord && p.targetWord === auto.targetWord
    );
    if (!fallbackCandidate) {
      fallbackCandidate = {
        startWord: auto.startWord,
        targetWord: auto.targetWord,
        optimalDistance: auto.optimalDistance,
        maxJumps: auto.maxJumps,
      };
    }
    if (!alreadyUsed && auto.optimalDistance >= minPreferredDist) {
      return {
        startWord: auto.startWord,
        targetWord: auto.targetWord,
        optimalDistance: auto.optimalDistance,
        maxJumps: auto.maxJumps,
      };
    }
    if (!alreadyUsed && attempt >= 1) {
      return {
        startWord: auto.startWord,
        targetWord: auto.targetWord,
        optimalDistance: auto.optimalDistance,
        maxJumps: auto.maxJumps,
      };
    }
  }

  if (fallbackCandidate) return fallbackCandidate;

  // Fallback determinístico para grafos pequenos de teste
  const cfg = DIFFICULTIES[difficulty];
  const words = graph.getWordsByLength(cfg.wordLength);
  for (const w of words) {
    const drawn = generator.drawTarget(w, difficulty);
    if (drawn) {
      return {
        startWord: drawn.startWord,
        targetWord: drawn.targetWord,
        optimalDistance: drawn.optimalDistance,
        maxJumps: drawn.maxJumps,
      };
    }
  }

  throw new DuelDomainError(
    'CHALLENGE_GENERATION_FAILED',
    500,
    'Não foi possível gerar um desafio válido para o duelo.'
  );
}

export class PrismaDuelStore {
  constructor(private readonly prisma: PrismaClient) {}

  async startDuel(input: StartDuelInput): Promise<PublicDuelMatch> {
    const durationSeconds = input.roundDurationSeconds ?? DUEL_ROUND_DURATION_SECONDS;

    const preRoom = await this.prisma.room.findUnique({
      where: { code: input.roomCode },
      select: { id: true, hostPlayerId: true, status: true, difficulty: true },
    });
    if (!preRoom) {
      throw new DuelDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
    }
    if (preRoom.hostPlayerId !== input.hostPlayerId) {
      throw new DuelDomainError(
        'FORBIDDEN_HOST_ONLY',
        403,
        'Apenas o anfitrião pode iniciar o duelo.'
      );
    }

    // Gera desafio fora da transação para evitar timeout de lock/transação no PostgreSQL
    const preDrawn = drawChallengeForDuel(
      input.generator,
      input.graph,
      preRoom.difficulty as DifficultyId,
      []
    );

    const duelId = await this.prisma.$transaction(
      async (tx) => {
        const lockedRooms = await tx.$queryRaw<
          Array<{
            id: string;
            code: string;
            hostPlayerId: string;
            status: string;
            difficulty: string;
            duelMode: string;
            duelTargetScore: number;
          }>
        >`SELECT "id", "code", "hostPlayerId", "status", "difficulty", "duelMode", "duelTargetScore" FROM "Room" WHERE "code" = ${input.roomCode} FOR UPDATE`;

        if (lockedRooms.length === 0) {
          throw new DuelDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
        }

        const room = lockedRooms[0];
        if (room.hostPlayerId !== input.hostPlayerId) {
          throw new DuelDomainError(
            'FORBIDDEN_HOST_ONLY',
            403,
            'Apenas o anfitrião pode iniciar o duelo.'
          );
        }
        if (room.status !== 'waiting' && room.status !== 'starting') {
          throw new DuelDomainError(
            'ROOM_INVALID_STATE',
            409,
            'A sala não está pronta para iniciar um novo duelo.'
          );
        }

        const activeDuel = await tx.duelMatch.findFirst({
          where: { roomId: room.id, status: 'in_progress' },
          select: { id: true },
        });
        if (activeDuel) {
          throw new DuelDomainError(
            'DUEL_IN_PROGRESS',
            409,
            'Já existe um duelo em andamento nesta sala.'
          );
        }

        const activePlayers = await tx.roomPlayer.findMany({
          where: { roomId: room.id, status: { not: 'left' } },
          orderBy: { joinedAt: 'asc' },
        });

        if (activePlayers.length < 2) {
          throw new DuelDomainError(
            'NOT_ENOUGH_PLAYERS',
            400,
            'São necessários pelo menos 2 jogadores na sala para iniciar o duelo.'
          );
        }

        const mode: DuelTargetMode = isValidDuelTargetMode(room.duelMode)
          ? room.duelMode
          : 'classic';
        const targetScore = DUEL_TARGET_MODES[mode].targetScore;
        const drawn =
          room.difficulty === preRoom.difficulty
            ? preDrawn
            : drawChallengeForDuel(
                input.generator,
                input.graph,
                room.difficulty as DifficultyId,
                []
              );

      const now = new Date();
      const endsAt = new Date(now.getTime() + durationSeconds * 1000);

      await tx.room.update({
        where: { id: room.id },
        data: { status: 'in_progress', updatedAt: now },
      });

      const duel = await tx.duelMatch.create({
        data: {
          roomId: room.id,
          difficulty: room.difficulty,
          mode,
          targetScore,
          status: 'in_progress',
          currentRoundNumber: 1,
          startedAt: now,
          scores: {
            create: activePlayers.map((p) => ({
              playerId: p.playerId,
              totalScore: 0,
            })),
          },
        },
      });

      await tx.duelRound.create({
        data: {
          duelId: duel.id,
          roundNumber: 1,
          difficulty: room.difficulty,
          startWord: drawn.startWord,
          targetWord: drawn.targetWord,
          optimalDistance: drawn.optimalDistance,
          maxJumps: drawn.maxJumps,
          status: 'active',
          durationSeconds,
          startedAt: now,
          endsAt,
          playerStates: {
            create: activePlayers.map((p) => ({
              playerId: p.playerId,
              ladder: [drawn.startWord],
              attemptNumber: 1,
              invalidAttempts: 0,
              validMoves: 0,
              status: 'playing',
              earnedPoints: 0,
            })),
          },
        },
      });

      return duel.id;
      },
      { timeout: 15000 }
    );

    const loaded = await this.getDuelForPlayer(duelId, input.hostPlayerId);
    if (!loaded) {
      throw new DuelDomainError('DUEL_NOT_FOUND', 404, 'Duelo não encontrado.');
    }
    return loaded;
  }

  async submitDuelMove(input: SubmitDuelMoveInput): Promise<SubmitDuelMoveResult> {
    const now = input.now ?? new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const lockedDuels = await tx.$queryRaw<
        Array<{
          id: string;
          roomId: string;
          difficulty: string;
          targetScore: number;
          status: string;
          currentRoundNumber: number;
        }>
      >`SELECT "id", "roomId", "difficulty", "targetScore", "status", "currentRoundNumber" FROM "DuelMatch" WHERE "id" = ${input.duelId} FOR UPDATE`;

      if (lockedDuels.length === 0) {
        throw new DuelDomainError('DUEL_NOT_FOUND', 404, 'Duelo não encontrado.');
      }
      const duel = lockedDuels[0];
      if (duel.status !== 'in_progress') {
        throw new DuelDomainError('DUEL_FINISHED', 409, 'Este duelo já foi encerrado.');
      }

      const lockedRounds = await tx.$queryRaw<
        Array<{
          id: string;
          roundNumber: number;
          difficulty: string;
          startWord: string;
          targetWord: string;
          optimalDistance: number | null;
          maxJumps: number;
          status: string;
          durationSeconds: number;
          startedAt: Date;
          endsAt: Date;
        }>
      >`SELECT "id", "roundNumber", "difficulty", "startWord", "targetWord", "optimalDistance", "maxJumps", "status", "durationSeconds", "startedAt", "endsAt" FROM "DuelRound" WHERE "duelId" = ${duel.id} ORDER BY "roundNumber" DESC LIMIT 1 FOR UPDATE`;

      if (lockedRounds.length === 0) {
        throw new DuelDomainError('ROUND_NOT_FOUND', 404, 'Rodada não encontrada.');
      }
      const round = lockedRounds[0];
      if (round.status !== 'active') {
        throw new DuelDomainError('ROUND_FINISHED', 409, 'Este desafio já foi encerrado.');
      }

      // Verifica expiração do cronômetro oficial do servidor
      if (now.getTime() >= round.endsAt.getTime()) {
        const closed = await this.closeRoundInsideTx(tx, duel, round.id, now);
        return {
          outcome: 'round_expired' as const,
          roundFinished: true,
          duelFinished: closed.duelFinished,
        };
      }

      const lockedStates = await tx.$queryRaw<
        Array<{
          id: string;
          playerId: string;
          ladder: string[];
          attemptNumber: number;
          invalidAttempts: number;
          validMoves: number;
          status: string;
        }>
      >`SELECT "id", "playerId", "ladder", "attemptNumber", "invalidAttempts", "validMoves", "status" FROM "DuelRoundPlayerState" WHERE "roundId" = ${round.id} AND "playerId" = ${input.playerId} FOR UPDATE`;

      if (lockedStates.length === 0) {
        throw new DuelDomainError('NOT_IN_DUEL', 403, 'Você não é participante deste duelo.');
      }

      const pState = lockedStates[0];
      if (pState.status !== 'playing') {
        throw new DuelDomainError(
          'PLAYER_ROUND_ALREADY_FINISHED',
          409,
          'Você já concluiu este desafio.'
        );
      }

      const difficulty = round.difficulty as DifficultyId;
      const gameState: GameState = {
        difficulty,
        wordLength: DIFFICULTIES[difficulty].wordLength,
        maxJumps: Math.max(round.maxJumps, pState.ladder.length + 10), // No duelo, jogador pode tentar caminhos alternativos dentro dos 60s
        startWord: round.startWord,
        targetWord: round.targetWord,
        optimalDistance: round.optimalDistance,
        ladder: pState.ladder,
        jumpsUsed: pState.validMoves,
        status: 'active',
        stars: null,
      };

      const validation = validateMove(gameState, input.word, input.graph);
      if (!validation.valid) {
        await tx.duelRoundPlayerState.update({
          where: { id: pState.id },
          data: {
            attemptNumber: pState.attemptNumber + 1,
            invalidAttempts: pState.invalidAttempts + 1,
            updatedAt: now,
          },
        });
        return {
          outcome: 'invalid_move' as const,
          errorCode: validation.code,
          message: validation.message,
          roundFinished: false,
          duelFinished: false,
        };
      }

      const nextLadder = [...pState.ladder, validation.canonical];
      const nextValidMoves = pState.validMoves + 1;
      const reachedTarget = validation.normalized === normalizeWord(round.targetWord);

      if (!reachedTarget) {
        await tx.duelRoundPlayerState.update({
          where: { id: pState.id },
          data: {
            ladder: nextLadder,
            validMoves: nextValidMoves,
            updatedAt: now,
          },
        });
        return {
          outcome: 'moved' as const,
          roundFinished: false,
          duelFinished: false,
        };
      }

      // Jogador alcançou a palavra-alvo!
      const remainingSeconds = Math.min(
        round.durationSeconds,
        Math.max(0, Math.ceil((round.endsAt.getTime() - now.getTime()) / 1000))
      );
      const solveTimeMs = Math.max(0, now.getTime() - round.startedAt.getTime());
      const scoreBreakdown = calculateDuelScore(pState.attemptNumber, remainingSeconds);

      await tx.duelRoundPlayerState.update({
        where: { id: pState.id },
        data: {
          ladder: nextLadder,
          validMoves: nextValidMoves,
          status: 'solved',
          earnedPoints: scoreBreakdown.earnedPoints,
          remainingSeconds,
          solveTimeMs,
          finishedAt: now,
          updatedAt: now,
        },
      });

      const currentScoreRow = await tx.duelPlayerScore.findUnique({
        where: {
          duelId_playerId: { duelId: duel.id, playerId: input.playerId },
        },
      });

      const updatedTotalScore = (currentScoreRow?.totalScore ?? 0) + scoreBreakdown.earnedPoints;
      const nextBestScore = Math.max(
        currentScoreRow?.bestRoundScore ?? 0,
        scoreBreakdown.earnedPoints
      );
      const nextFastest =
        currentScoreRow?.fastestSolveMs == null
          ? solveTimeMs
          : Math.min(currentScoreRow.fastestSolveMs, solveTimeMs);

      await tx.duelPlayerScore.upsert({
        where: { duelId_playerId: { duelId: duel.id, playerId: input.playerId } },
        create: {
          duelId: duel.id,
          playerId: input.playerId,
          totalScore: scoreBreakdown.earnedPoints,
          roundsCompleted: 1,
          bestRoundScore: scoreBreakdown.earnedPoints,
          totalInvalidAttempts: pState.invalidAttempts,
          totalSolveTimeMs: solveTimeMs,
          fastestSolveMs: solveTimeMs,
        },
        update: {
          totalScore: updatedTotalScore,
          roundsCompleted: { increment: 1 },
          bestRoundScore: nextBestScore,
          totalInvalidAttempts: { increment: pState.invalidAttempts },
          totalSolveTimeMs: { increment: solveTimeMs },
          fastestSolveMs: nextFastest,
          updatedAt: now,
        },
      });

      const reachedTargetScore = updatedTotalScore >= duel.targetScore;
      const allStates = await tx.duelRoundPlayerState.findMany({
        where: { roundId: round.id },
        select: { status: true },
      });
      const everyoneFinished = allStates.every((s) => s.status !== 'playing');

      let roundFinished = false;
      let duelFinished = false;

      if (reachedTargetScore || everyoneFinished) {
        const closed = await this.closeRoundInsideTx(
          tx,
          duel,
          round.id,
          now,
          reachedTargetScore ? input.playerId : undefined
        );
        roundFinished = true;
        duelFinished = closed.duelFinished;
      }

      return {
        outcome: 'solved' as const,
        earnedPoints: scoreBreakdown.earnedPoints,
        roundFinished,
        duelFinished,
      };
    });

    const loaded = await this.getDuelForPlayer(input.duelId, input.playerId);
    if (!loaded) {
      throw new DuelDomainError('DUEL_NOT_FOUND', 404, 'Duelo não encontrado.');
    }

    return {
      outcome: txResult.outcome,
      duel: loaded,
      earnedPoints: 'earnedPoints' in txResult ? txResult.earnedPoints : undefined,
      errorCode: 'errorCode' in txResult ? txResult.errorCode : undefined,
      message: 'message' in txResult ? txResult.message : undefined,
      roundFinished: txResult.roundFinished,
      duelFinished: txResult.duelFinished,
    };
  }

  private async closeRoundInsideTx(
    tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
    duel: { id: string; roomId: string; targetScore: number },
    roundId: string,
    now: Date,
    explicitWinnerId?: string
  ): Promise<{ duelFinished: boolean }> {
    const allStates = await tx.duelRoundPlayerState.findMany({
      where: { roundId },
    });

    for (const st of allStates) {
      if (st.status === 'playing') {
        await tx.duelRoundPlayerState.update({
          where: { id: st.id },
          data: {
            status: 'failed',
            earnedPoints: 0,
            finishedAt: now,
            updatedAt: now,
          },
        });
        await tx.duelPlayerScore.upsert({
          where: { duelId_playerId: { duelId: duel.id, playerId: st.playerId } },
          create: {
            duelId: duel.id,
            playerId: st.playerId,
            totalScore: 0,
            roundsCompleted: 1,
            totalInvalidAttempts: st.invalidAttempts,
          },
          update: {
            roundsCompleted: { increment: 1 },
            totalInvalidAttempts: { increment: st.invalidAttempts },
            updatedAt: now,
          },
        });
      }
    }

    // Marca vencedor da rodada (maior pontuação > 0 na rodada; em empate de pontos, menor tempo)
    const finalStates = await tx.duelRoundPlayerState.findMany({
      where: { roundId },
    });
    const solvedStates = finalStates
      .filter((s) => s.status === 'solved' && s.earnedPoints > 0)
      .sort(
        (a, b) =>
          b.earnedPoints - a.earnedPoints ||
          (a.solveTimeMs ?? Number.MAX_SAFE_INTEGER) - (b.solveTimeMs ?? Number.MAX_SAFE_INTEGER)
      );
    if (solvedStates.length > 0) {
      await tx.duelPlayerScore.update({
        where: {
          duelId_playerId: { duelId: duel.id, playerId: solvedStates[0].playerId },
        },
        data: { roundsWon: { increment: 1 }, updatedAt: now },
      });
    }

    await tx.duelRound.update({
      where: { id: roundId },
      data: { status: 'finished', finishedAt: now },
    });

    // Verifica se algum jogador atingiu a meta de pontuação
    const scores = await tx.duelPlayerScore.findMany({
      where: { duelId: duel.id },
      orderBy: [{ totalScore: 'desc' }, { fastestSolveMs: 'asc' }],
    });

    const winnerId =
      explicitWinnerId ??
      scores.find((s) => s.totalScore >= duel.targetScore)?.playerId ??
      null;

    if (!winnerId) {
      return { duelFinished: false };
    }

    await tx.duelMatch.update({
      where: { id: duel.id },
      data: {
        status: 'finished',
        winnerPlayerId: winnerId,
        finishedAt: now,
        updatedAt: now,
      },
    });

    // Mantém a sala aberta e os jogadores preservados para revanche
    await tx.room.update({
      where: { id: duel.roomId },
      data: { status: 'waiting', updatedAt: now },
    });

    // Atualiza estatísticas persistentes de cada participante (Seção 10)
    const duelRounds = await tx.duelRound.findMany({
      where: { duelId: duel.id },
      include: { playerStates: true },
    });

    for (const sc of scores) {
      let challengesPlayed = 0;
      let challengesSolved = 0;
      for (const r of duelRounds) {
        const pst = r.playerStates.find((ps) => ps.playerId === sc.playerId);
        if (pst) {
          challengesPlayed += 1;
          if (pst.status === 'solved') challengesSolved += 1;
        }
      }

      const existingStats = await tx.playerDuelStats.findUnique({
        where: { playerId: sc.playerId },
      });
      const nextBest = Math.max(existingStats?.bestChallengeScore ?? 0, sc.bestRoundScore);
      const nextFastest =
        sc.fastestSolveMs == null
          ? existingStats?.fastestSolveMs ?? null
          : existingStats?.fastestSolveMs == null
            ? sc.fastestSolveMs
            : Math.min(existingStats.fastestSolveMs, sc.fastestSolveMs);

      await tx.playerDuelStats.upsert({
        where: { playerId: sc.playerId },
        create: {
          playerId: sc.playerId,
          matchesPlayed: 1,
          matchesWon: sc.playerId === winnerId ? 1 : 0,
          totalScore: sc.totalScore,
          challengesPlayed,
          challengesSolved,
          bestChallengeScore: nextBest,
          totalSolveTimeMs: sc.totalSolveTimeMs,
          fastestSolveMs: nextFastest,
          totalInvalidAttempts: sc.totalInvalidAttempts,
        },
        update: {
          matchesPlayed: { increment: 1 },
          matchesWon: { increment: sc.playerId === winnerId ? 1 : 0 },
          totalScore: { increment: sc.totalScore },
          challengesPlayed: { increment: challengesPlayed },
          challengesSolved: { increment: challengesSolved },
          bestChallengeScore: nextBest,
          totalSolveTimeMs: { increment: sc.totalSolveTimeMs },
          fastestSolveMs: nextFastest,
          totalInvalidAttempts: { increment: sc.totalInvalidAttempts },
          updatedAt: now,
        },
      });
    }

    return { duelFinished: true };
  }

  async finalizeExpiredRound(
    roundId: string,
    now = new Date()
  ): Promise<{ duelId: string; duelFinished: boolean } | null> {
    return this.prisma.$transaction(async (tx) => {
      const lockedRounds = await tx.$queryRaw<
        Array<{ id: string; duelId: string; status: string }>
      >`SELECT "id", "duelId", "status" FROM "DuelRound" WHERE "id" = ${roundId} FOR UPDATE`;

      if (lockedRounds.length === 0 || lockedRounds[0].status !== 'active') {
        return null;
      }

      const lockedDuels = await tx.$queryRaw<
        Array<{ id: string; roomId: string; targetScore: number; status: string }>
      >`SELECT "id", "roomId", "targetScore", "status" FROM "DuelMatch" WHERE "id" = ${lockedRounds[0].duelId} FOR UPDATE`;

      if (lockedDuels.length === 0 || lockedDuels[0].status !== 'in_progress') {
        return null;
      }

      const closed = await this.closeRoundInsideTx(tx, lockedDuels[0], roundId, now);
      return { duelId: lockedDuels[0].id, duelFinished: closed.duelFinished };
    });
  }

  async createNextRound(params: {
    duelId: string;
    generator: ChallengeGenerator;
    graph: WordGraph;
    roundDurationSeconds?: number;
  }): Promise<{ duelId: string; roundId: string; endsAt: Date } | null> {
    const durationSeconds = params.roundDurationSeconds ?? DUEL_ROUND_DURATION_SECONDS;

    const preDuel = await this.prisma.duelMatch.findUnique({
      where: { id: params.duelId },
      select: {
        id: true,
        difficulty: true,
        status: true,
        rounds: {
          orderBy: { roundNumber: 'asc' },
          select: { startWord: true, targetWord: true },
        },
      },
    });
    if (!preDuel || preDuel.status !== 'in_progress') {
      return null;
    }

    // Gera próximo desafio fora da transação para evitar timeout no PostgreSQL
    const preDrawn = drawChallengeForDuel(
      params.generator,
      params.graph,
      preDuel.difficulty as DifficultyId,
      preDuel.rounds.map((r) => ({ startWord: r.startWord, targetWord: r.targetWord }))
    );

    return this.prisma.$transaction(
      async (tx) => {
        const lockedDuels = await tx.$queryRaw<
          Array<{
            id: string;
            roomId: string;
            difficulty: string;
            status: string;
            currentRoundNumber: number;
          }>
        >`SELECT "id", "roomId", "difficulty", "status", "currentRoundNumber" FROM "DuelMatch" WHERE "id" = ${params.duelId} FOR UPDATE`;

        if (lockedDuels.length === 0 || lockedDuels[0].status !== 'in_progress') {
          return null;
        }
        const duel = lockedDuels[0];

        const existingActive = await tx.duelRound.findFirst({
          where: { duelId: duel.id, status: 'active' },
          select: { id: true },
        });
        if (existingActive) {
          return null;
        }

        const previousRounds = await tx.duelRound.findMany({
          where: { duelId: duel.id },
          orderBy: { roundNumber: 'asc' },
          select: { roundNumber: true },
        });

        const activePlayers = await tx.roomPlayer.findMany({
          where: { roomId: duel.roomId, status: { not: 'left' } },
          orderBy: { joinedAt: 'asc' },
        });
        if (activePlayers.length < 2) {
          return null;
        }

        await tx.duelPlayerScore.createMany({
          data: activePlayers.map((p) => ({
            duelId: duel.id,
            playerId: p.playerId,
            totalScore: 0,
          })),
          skipDuplicates: true,
        });

        const nextRoundNumber =
          (previousRounds.length > 0
            ? previousRounds[previousRounds.length - 1].roundNumber
            : duel.currentRoundNumber) + 1;

        const drawn = preDrawn;

      const now = new Date();
      const endsAt = new Date(now.getTime() + durationSeconds * 1000);

      await tx.duelMatch.update({
        where: { id: duel.id },
        data: { currentRoundNumber: nextRoundNumber, updatedAt: now },
      });

      const createdRound = await tx.duelRound.create({
        data: {
          duelId: duel.id,
          roundNumber: nextRoundNumber,
          difficulty: duel.difficulty,
          startWord: drawn.startWord,
          targetWord: drawn.targetWord,
          optimalDistance: drawn.optimalDistance,
          maxJumps: drawn.maxJumps,
          status: 'active',
          durationSeconds,
          startedAt: now,
          endsAt,
          playerStates: {
            create: activePlayers.map((p) => ({
              playerId: p.playerId,
              ladder: [drawn.startWord],
              attemptNumber: 1,
              invalidAttempts: 0,
              validMoves: 0,
              status: 'playing',
              earnedPoints: 0,
            })),
          },
        },
      });

      return { duelId: duel.id, roundId: createdRound.id, endsAt };
      },
      { timeout: 15000 }
    );
  }

  async getDuelForPlayer(
    duelId: string,
    requesterPlayerId: string
  ): Promise<PublicDuelMatch | null> {
    const duel = await this.prisma.duelMatch.findUnique({
      where: { id: duelId },
      include: {
        room: {
          include: {
            players: {
              include: {
                player: { select: { nickname: true, avatarId: true } },
              },
            },
          },
        },
        scores: {
          include: {
            player: { select: { nickname: true, avatarId: true } },
          },
        },
        rounds: {
          orderBy: { roundNumber: 'asc' },
          include: {
            playerStates: {
              include: {
                player: { select: { nickname: true, avatarId: true } },
              },
            },
          },
        },
      },
    });

    if (!duel) return null;

    const isParticipant =
      duel.scores.some((s) => s.playerId === requesterPlayerId) ||
      duel.room.players.some((p) => p.playerId === requesterPlayerId && p.status !== 'left');
    if (!isParticipant) {
      throw new DuelDomainError('NOT_IN_DUEL', 403, 'Você não participa deste duelo.');
    }

    const rpMap = new Map(duel.room.players.map((rp) => [rp.playerId, rp]));
    const maxScore = Math.max(0, ...duel.scores.map((s) => s.totalScore));
    const sortedScores = [...duel.scores].sort(
      (a, b) =>
        b.totalScore - a.totalScore ||
        (a.fastestSolveMs ?? Number.MAX_SAFE_INTEGER) -
          (b.fastestSolveMs ?? Number.MAX_SAFE_INTEGER) ||
        a.player.nickname.localeCompare(b.player.nickname)
    );
    const leaderPlayerId = maxScore > 0 ? sortedScores[0]?.playerId ?? null : null;

    const scores: PublicDuelParticipantScore[] = sortedScores.map((sc) => {
      const rp = rpMap.get(sc.playerId);
      return {
        playerId: sc.playerId,
        nickname: sc.player.nickname,
        avatarId: sc.player.avatarId as PlayerAvatarId,
        role: (rp?.role as RoomPlayerRole) ?? 'player',
        connectionStatus: (rp?.status as RoomPlayerStatus) ?? 'disconnected',
        totalScore: sc.totalScore,
        progressPercent: Math.min(
          100,
          Math.round((sc.totalScore / Math.max(1, duel.targetScore)) * 100)
        ),
        roundsCompleted: sc.roundsCompleted,
        roundsWon: sc.roundsWon,
        bestRoundScore: sc.bestRoundScore,
        fastestSolveMs: sc.fastestSolveMs,
        totalInvalidAttempts: sc.totalInvalidAttempts,
        isLeader: leaderPlayerId === sc.playerId,
      };
    });

    const now = new Date();
    const latestRound = duel.rounds.length > 0 ? duel.rounds[duel.rounds.length - 1] : null;
    let currentRound: PublicDuelRound | null = null;

    if (latestRound) {
      const isRoundFinished = latestRound.status === 'finished';
      const remainingSeconds = isRoundFinished
        ? 0
        : Math.min(
            latestRound.durationSeconds,
            Math.max(0, Math.ceil((latestRound.endsAt.getTime() - now.getTime()) / 1000))
          );

      const myRaw = latestRound.playerStates.find((ps) => ps.playerId === requesterPlayerId);
      const opponentsRaw = latestRound.playerStates.filter(
        (ps) => ps.playerId !== requesterPlayerId
      );

      currentRound = {
        id: latestRound.id,
        roundNumber: latestRound.roundNumber,
        difficulty: latestRound.difficulty as DifficultyId,
        startWord: latestRound.startWord,
        targetWord: latestRound.targetWord,
        optimalDistance: isRoundFinished ? latestRound.optimalDistance : null,
        maxJumps: latestRound.maxJumps,
        status: latestRound.status as DuelRoundStatus,
        durationSeconds: latestRound.durationSeconds,
        startedAt: latestRound.startedAt.toISOString(),
        endsAt: latestRound.endsAt.toISOString(),
        serverNow: now.toISOString(),
        remainingSeconds,
        myState: myRaw
          ? {
              ladder: myRaw.ladder,
              attemptNumber: myRaw.attemptNumber,
              invalidAttempts: myRaw.invalidAttempts,
              validMoves: myRaw.validMoves,
              status: myRaw.status as DuelPlayerRoundStatus,
              earnedPoints: myRaw.earnedPoints,
              remainingSeconds: myRaw.remainingSeconds,
              solveTimeMs: myRaw.solveTimeMs,
            }
          : {
              ladder: [latestRound.startWord],
              attemptNumber: 1,
              invalidAttempts: 0,
              validMoves: 0,
              status: 'failed',
              earnedPoints: 0,
              remainingSeconds: null,
              solveTimeMs: null,
            },
        opponents: opponentsRaw.map((op) => {
          const rp = rpMap.get(op.playerId);
          return {
            playerId: op.playerId,
            nickname: op.player.nickname,
            avatarId: op.player.avatarId as PlayerAvatarId,
            connectionStatus: (rp?.status as RoomPlayerStatus) ?? 'disconnected',
            status: op.status as DuelPlayerRoundStatus,
            earnedPoints: op.earnedPoints,
            invalidAttempts: op.invalidAttempts,
            validMoves: op.validMoves,
            solveTimeMs: op.solveTimeMs,
            // Privacidade: não revela o caminho do adversário enquanto a rodada está ativa!
            ladder: isRoundFinished ? op.ladder : null,
          };
        }),
      };
    }

    const roundHistory: PublicDuelRoundHistoryItem[] = duel.rounds
      .filter((r) => r.status === 'finished')
      .map((r) => ({
        roundId: r.id,
        roundNumber: r.roundNumber,
        startWord: r.startWord,
        targetWord: r.targetWord,
        optimalDistance: r.optimalDistance,
        status: r.status as DuelRoundStatus,
        results: r.playerStates
          .map((ps) => ({
            playerId: ps.playerId,
            nickname: ps.player.nickname,
            avatarId: ps.player.avatarId as PlayerAvatarId,
            status: ps.status as DuelPlayerRoundStatus,
            earnedPoints: ps.earnedPoints,
            invalidAttempts: ps.invalidAttempts,
            solveTimeMs: ps.solveTimeMs,
            ladder: ps.ladder,
          }))
          .sort((a, b) => b.earnedPoints - a.earnedPoints),
      }));

    return {
      id: duel.id,
      roomId: duel.roomId,
      roomCode: duel.room.code,
      difficulty: duel.difficulty as DifficultyId,
      mode: (isValidDuelTargetMode(duel.mode) ? duel.mode : 'classic') as DuelTargetMode,
      targetScore: duel.targetScore,
      status: duel.status as DuelMatchStatus,
      winnerPlayerId: duel.winnerPlayerId,
      leaderPlayerId,
      currentRoundNumber: duel.currentRoundNumber,
      scores,
      currentRound,
      roundHistory,
      startedAt: duel.startedAt.toISOString(),
      finishedAt: duel.finishedAt ? duel.finishedAt.toISOString() : null,
    };
  }

  async getLatestDuelByRoomCode(
    roomCode: string,
    requesterPlayerId: string
  ): Promise<PublicDuelMatch | null> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode },
      include: {
        duels: { orderBy: { startedAt: 'desc' }, take: 1, select: { id: true } },
      },
    });
    if (!room || room.duels.length === 0) return null;
    return this.getDuelForPlayer(room.duels[0].id, requesterPlayerId);
  }

  async getPreviousDuelId(roomCode: string, currentDuelId: string): Promise<string | null> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode },
      include: {
        duels: {
          where: { id: { not: currentDuelId } },
          orderBy: { startedAt: 'desc' },
          take: 1,
          select: { id: true },
        },
      },
    });
    return room?.duels[0]?.id ?? null;
  }

  async listParticipantIds(duelId: string): Promise<string[]> {
    const rows = await this.prisma.duelPlayerScore.findMany({
      where: { duelId },
      select: { playerId: true },
    });
    return rows.map((r) => r.playerId);
  }

  async syncPlayerConnection(
    duelId: string,
    playerId: string,
    status: 'connected' | 'disconnected'
  ): Promise<boolean> {
    const duel = await this.prisma.duelMatch.findUnique({
      where: { id: duelId },
      select: { roomId: true },
    });
    if (!duel) return false;
    const rp = await this.prisma.roomPlayer.findUnique({
      where: { roomId_playerId: { roomId: duel.roomId, playerId } },
    });
    if (!rp || rp.status === 'left' || rp.status === status) return false;
    await this.prisma.roomPlayer.update({
      where: { id: rp.id },
      data: { status, lastSeenAt: new Date() },
    });
    return true;
  }

  async listActiveRoundsForRecovery(): Promise<ActiveDuelRoundRecoveryItem[]> {
    const rounds = await this.prisma.duelRound.findMany({
      where: {
        status: 'active',
        duel: { status: 'in_progress' },
      },
      select: { id: true, duelId: true, endsAt: true },
    });
    return rounds.map((r) => ({
      duelId: r.duelId,
      roundId: r.id,
      endsAt: r.endsAt,
    }));
  }

  async listPendingNextRoundsForRecovery(): Promise<PendingNextRoundRecoveryItem[]> {
    const duels = await this.prisma.duelMatch.findMany({
      where: { status: 'in_progress' },
      include: {
        rounds: {
          where: { status: 'active' },
          select: { id: true },
        },
      },
    });
    return duels.filter((d) => d.rounds.length === 0).map((d) => ({ duelId: d.id }));
  }

  async getPlayerDuelStats(playerId: string): Promise<PublicPlayerDuelStats> {
    const st = await this.prisma.playerDuelStats.findUnique({
      where: { playerId },
    });
    if (!st) {
      return {
        playerId,
        matchesPlayed: 0,
        matchesWon: 0,
        totalScore: 0,
        challengesPlayed: 0,
        challengesSolved: 0,
        averageChallengeScore: 0,
        bestChallengeScore: 0,
        averageSolveTimeMs: null,
        fastestSolveMs: null,
        averageInvalidAttempts: 0,
        solveRatePercent: 0,
      };
    }

    return {
      playerId,
      matchesPlayed: st.matchesPlayed,
      matchesWon: st.matchesWon,
      totalScore: st.totalScore,
      challengesPlayed: st.challengesPlayed,
      challengesSolved: st.challengesSolved,
      averageChallengeScore:
        st.challengesPlayed > 0 ? Math.round(st.totalScore / st.challengesPlayed) : 0,
      bestChallengeScore: st.bestChallengeScore,
      averageSolveTimeMs:
        st.challengesSolved > 0 ? Math.round(st.totalSolveTimeMs / st.challengesSolved) : null,
      fastestSolveMs: st.fastestSolveMs,
      averageInvalidAttempts:
        st.challengesPlayed > 0
          ? Number((st.totalInvalidAttempts / st.challengesPlayed).toFixed(2))
          : 0,
      solveRatePercent:
        st.challengesPlayed > 0
          ? Math.round((st.challengesSolved / st.challengesPlayed) * 100)
          : 0,
    };
  }
}
