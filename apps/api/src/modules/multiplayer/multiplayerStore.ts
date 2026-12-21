import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  ChallengeGenerator,
  DIFFICULTIES,
  normalizeWord,
  validateMove,
  WordGraph,
  type DifficultyId,
  type GameState,
} from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import type { RoomPlayerRole, RoomPlayerStatus } from '../rooms/roomTypes.js';
import {
  MultiplayerDomainError,
  type MultiplayerGameResult,
  type MultiplayerGameStatus,
  type PublicMultiplayerGame,
  type PublicMultiplayerMove,
  type PublicMultiplayerParticipant,
} from './multiplayerTypes.js';

export interface StartMultiplayerGameInput {
  roomCode: string;
  hostPlayerId: string;
  generator: ChallengeGenerator;
  graph: WordGraph;
}

export interface SubmitMultiplayerMoveInput {
  gameId: string;
  playerId: string;
  word: string;
  expectedTurnVersion: number;
  graph: WordGraph;
}

export interface SubmitMultiplayerMoveResult {
  game: PublicMultiplayerGame;
  move: PublicMultiplayerMove;
  outcome: 'continue' | 'won' | 'no_winner';
}

export interface ActiveDisconnectRecoveryItem {
  gameId: string;
  currentTurnPlayerId: string;
  turnVersion: number;
  turnStartedAt: Date;
}

export interface MultiplayerStore {
  startGame(input: StartMultiplayerGameInput): Promise<PublicMultiplayerGame>;
  getGameById(gameId: string, requesterPlayerId: string): Promise<PublicMultiplayerGame | null>;
  getLatestGameByRoomCode(
    roomCode: string,
    requesterPlayerId: string
  ): Promise<PublicMultiplayerGame | null>;
  submitMove(input: SubmitMultiplayerMoveInput): Promise<SubmitMultiplayerMoveResult>;
  advanceTurnOnTimeout(
    gameId: string,
    disconnectedPlayerId: string,
    expectedTurnVersion: number
  ): Promise<PublicMultiplayerGame | null>;
  syncConnectionState(
    gameId: string,
    playerId: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ game: PublicMultiplayerGame; changed: boolean; pausedOrResumed: boolean } | null>;
  listActiveGamesWithDisconnectedTurn(): Promise<ActiveDisconnectRecoveryItem[]>;
}

function drawChallengeForRoom(
  generator: ChallengeGenerator,
  graph: WordGraph,
  difficulty: DifficultyId
): { startWord: string; targetWord: string; optimalDistance: number | null; maxJumps: number } {
  const auto = generator.drawAutoChallenge(difficulty);
  if (auto) {
    return {
      startWord: auto.startWord,
      targetWord: auto.targetWord,
      optimalDistance: auto.optimalDistance,
      maxJumps: auto.maxJumps,
    };
  }

  // Fallback determinístico para grafos pequenos de teste sem metadados completos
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

  throw new MultiplayerDomainError(
    'CHALLENGE_GENERATION_FAILED',
    500,
    'Não foi possível gerar um desafio válido para esta dificuldade.'
  );
}

function buildPublicMultiplayerGame(params: {
  id: string;
  roomId: string;
  roomCode: string;
  difficulty: string;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  maxJumps: number;
  status: string;
  result: string | null;
  turnOrder: string[];
  currentTurnIndex: number;
  currentTurnPlayerId: string;
  turnVersion: number;
  totalMoves: number;
  winnerPlayerId: string | null;
  turnStartedAt: Date;
  startedAt: Date;
  finishedAt: Date | null;
  moves: Array<{
    id: number;
    playerId: string;
    word: string;
    moveNumber: number;
    turnVersion: number;
    createdAt: Date;
    player: { nickname: string; avatarId: string };
  }>;
  roomPlayers: Array<{
    playerId: string;
    role: string;
    status: string;
    player: { nickname: string; avatarId: string };
  }>;
}): PublicMultiplayerGame {
  const sortedMoves = [...params.moves].sort((a, b) => a.moveNumber - b.moveNumber);
  const publicMoves: PublicMultiplayerMove[] = sortedMoves.map((m) => ({
    id: m.id,
    playerId: m.playerId,
    nickname: m.player.nickname,
    avatarId: m.player.avatarId as PlayerAvatarId,
    word: m.word,
    moveNumber: m.moveNumber,
    turnVersion: m.turnVersion,
    createdAt: m.createdAt.toISOString(),
  }));

  const movesCountByPlayer = new Map<string, number>();
  for (const m of sortedMoves) {
    movesCountByPlayer.set(m.playerId, (movesCountByPlayer.get(m.playerId) ?? 0) + 1);
  }

  const playerMap = new Map(params.roomPlayers.map((rp) => [rp.playerId, rp]));
  const participants: PublicMultiplayerParticipant[] = params.turnOrder.map((pid) => {
    const rp = playerMap.get(pid);
    return {
      playerId: pid,
      nickname: rp?.player.nickname ?? 'Jogador',
      avatarId: (rp?.player.avatarId as PlayerAvatarId) ?? 'owl',
      role: (rp?.role as RoomPlayerRole) ?? 'player',
      status: (rp?.status as RoomPlayerStatus) ?? 'disconnected',
      movesCount: movesCountByPlayer.get(pid) ?? 0,
    };
  });

  const isFinished = params.status === 'finished';
  const durationMs =
    isFinished && params.finishedAt
      ? Math.max(0, params.finishedAt.getTime() - params.startedAt.getTime())
      : null;

  return {
    id: params.id,
    roomId: params.roomId,
    roomCode: params.roomCode,
    difficulty: params.difficulty as DifficultyId,
    startWord: params.startWord,
    targetWord: params.targetWord,
    optimalDistance: isFinished ? params.optimalDistance : null,
    maxJumps: params.maxJumps,
    status: params.status as MultiplayerGameStatus,
    result: params.result as MultiplayerGameResult,
    turnOrder: params.turnOrder,
    currentTurnIndex: params.currentTurnIndex,
    currentTurnPlayerId: params.currentTurnPlayerId,
    turnVersion: params.turnVersion,
    totalMoves: params.totalMoves,
    winnerPlayerId: params.winnerPlayerId,
    ladder: [params.startWord, ...sortedMoves.map((m) => m.word)],
    moves: publicMoves,
    participants,
    turnStartedAt: params.turnStartedAt.toISOString(),
    startedAt: params.startedAt.toISOString(),
    finishedAt: params.finishedAt ? params.finishedAt.toISOString() : null,
    durationMs,
  };
}

function validateAndAdvanceState(params: {
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  maxJumps: number;
  status: string;
  turnOrder: string[];
  currentTurnIndex: number;
  currentTurnPlayerId: string;
  turnVersion: number;
  totalMoves: number;
  existingMoveWords: string[];
  playerId: string;
  rawWord: string;
  expectedTurnVersion: number;
  graph: WordGraph;
}) {
  if (params.status === 'finished') {
    throw new MultiplayerDomainError('GAME_FINISHED', 409, 'Esta partida já foi encerrada.');
  }
  if (!params.turnOrder.includes(params.playerId)) {
    throw new MultiplayerDomainError(
      'PLAYER_NOT_IN_GAME',
      403,
      'Você não é participante desta partida.'
    );
  }
  if (params.status === 'paused') {
    throw new MultiplayerDomainError(
      'GAME_PAUSED',
      409,
      'A partida está pausada aguardando reconexão.'
    );
  }
  if (params.currentTurnPlayerId !== params.playerId) {
    throw new MultiplayerDomainError('NOT_YOUR_TURN', 409, 'Ainda não é a sua vez de jogar.');
  }
  if (params.expectedTurnVersion !== params.turnVersion) {
    throw new MultiplayerDomainError(
      'STALE_TURN_VERSION',
      409,
      'O turno já foi atualizado. Sincronize o estado da partida.'
    );
  }

  const state: GameState = {
    difficulty: params.difficulty,
    wordLength: DIFFICULTIES[params.difficulty].wordLength,
    maxJumps: params.maxJumps,
    startWord: params.startWord,
    targetWord: params.targetWord,
    optimalDistance: params.optimalDistance,
    ladder: [params.startWord, ...params.existingMoveWords],
    jumpsUsed: params.totalMoves,
    status: 'active',
    stars: null,
  };

  const validation = validateMove(state, params.rawWord, params.graph);
  if (!validation.valid) {
    if (validation.code === 'WORD_REPEATED') {
      throw new MultiplayerDomainError(
        'WORD_ALREADY_USED',
        422,
        validation.message,
        validation.code
      );
    }
    throw new MultiplayerDomainError('INVALID_MOVE', 422, validation.message, validation.code);
  }

  const nextTotalMoves = params.totalMoves + 1;
  const nextTurnVersion = params.turnVersion + 1;
  const reachedTarget = validation.normalized === normalizeWord(params.targetWord);
  const reachedLimit = !reachedTarget && nextTotalMoves >= params.maxJumps;

  const outcome: 'continue' | 'won' | 'no_winner' = reachedTarget
    ? 'won'
    : reachedLimit
      ? 'no_winner'
      : 'continue';

  const nextTurnIndex =
    outcome === 'continue' ? (params.currentTurnIndex + 1) % params.turnOrder.length : params.currentTurnIndex;
  const nextTurnPlayerId =
    outcome === 'continue' ? params.turnOrder[nextTurnIndex] : params.currentTurnPlayerId;

  return {
    canonicalWord: validation.canonical,
    normalizedWord: validation.normalized,
    nextTotalMoves,
    nextTurnVersion,
    nextTurnIndex,
    nextTurnPlayerId,
    outcome,
  };
}

export class PrismaMultiplayerStore implements MultiplayerStore {
  constructor(private readonly prisma: PrismaClient) {}

  async startGame(input: StartMultiplayerGameInput): Promise<PublicMultiplayerGame> {
    const challenge = await this.prisma.$transaction(async (tx) => {
      const lockedRooms = await tx.$queryRaw<
        Array<{ id: string; code: string; hostPlayerId: string; status: string; difficulty: string }>
      >`SELECT "id", "code", "hostPlayerId", "status", "difficulty" FROM "Room" WHERE "code" = ${input.roomCode} FOR UPDATE`;

      if (lockedRooms.length === 0) {
        throw new MultiplayerDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
      }

      const room = lockedRooms[0];
      if (room.hostPlayerId !== input.hostPlayerId) {
        throw new MultiplayerDomainError(
          'FORBIDDEN_HOST_ONLY',
          403,
          'Apenas o anfitrião pode iniciar a partida.'
        );
      }
      if (room.status !== 'waiting' && room.status !== 'starting') {
        throw new MultiplayerDomainError(
          'ROOM_INVALID_STATE',
          409,
          'A sala não está pronta para iniciar uma nova partida.'
        );
      }

      const activePlayers = await tx.roomPlayer.findMany({
        where: { roomId: room.id, status: { not: 'left' } },
        orderBy: { joinedAt: 'asc' },
      });

      if (activePlayers.length < 2) {
        throw new MultiplayerDomainError(
          'NOT_ENOUGH_PLAYERS',
          400,
          'São necessários pelo menos 2 jogadores para iniciar.'
        );
      }

      const allConnected = activePlayers.every((p) => p.status === 'connected');
      if (!allConnected) {
        throw new MultiplayerDomainError(
          'PLAYERS_NOT_CONNECTED',
          409,
          'Todos os participantes precisam estar conectados para iniciar.'
        );
      }

      const drawn = drawChallengeForRoom(
        input.generator,
        input.graph,
        room.difficulty as DifficultyId
      );
      const turnOrder = activePlayers.map((p) => p.playerId);
      const now = new Date();

      await tx.room.update({
        where: { id: room.id },
        data: { status: 'in_progress', updatedAt: now },
      });

      const created = await tx.multiplayerGame.create({
        data: {
          roomId: room.id,
          difficulty: room.difficulty,
          startWord: drawn.startWord,
          targetWord: drawn.targetWord,
          optimalDistance: drawn.optimalDistance,
          maxJumps: drawn.maxJumps,
          status: 'active',
          turnOrder,
          currentTurnIndex: 0,
          currentTurnPlayerId: turnOrder[0],
          turnVersion: 1,
          totalMoves: 0,
          turnStartedAt: now,
          startedAt: now,
        },
      });

      return created.id;
    });

    const loaded = await this.getGameById(challenge, input.hostPlayerId);
    if (!loaded) {
      throw new MultiplayerDomainError('GAME_NOT_FOUND', 404, 'Partida não encontrada.');
    }
    return loaded;
  }

  private async fetchPublicGame(gameId: string, requesterPlayerId?: string): Promise<PublicMultiplayerGame | null> {
    const game = await this.prisma.multiplayerGame.findUnique({
      where: { id: gameId },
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
        moves: {
          include: {
            player: { select: { nickname: true, avatarId: true } },
          },
          orderBy: { moveNumber: 'asc' },
        },
      },
    });

    if (!game) return null;
    if (requesterPlayerId && !game.turnOrder.includes(requesterPlayerId)) {
      throw new MultiplayerDomainError(
        'PLAYER_NOT_IN_GAME',
        403,
        'Você não faz parte desta partida.'
      );
    }

    return buildPublicMultiplayerGame({
      ...game,
      roomCode: game.room.code,
      roomPlayers: game.room.players,
    });
  }

  async getGameById(gameId: string, requesterPlayerId: string): Promise<PublicMultiplayerGame | null> {
    return this.fetchPublicGame(gameId, requesterPlayerId);
  }

  async getLatestGameByRoomCode(
    roomCode: string,
    requesterPlayerId: string
  ): Promise<PublicMultiplayerGame | null> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode },
      include: {
        games: { orderBy: { startedAt: 'desc' }, take: 1 },
      },
    });
    if (!room || room.games.length === 0) return null;
    return this.fetchPublicGame(room.games[0].id, requesterPlayerId);
  }

  async submitMove(input: SubmitMultiplayerMoveInput): Promise<SubmitMultiplayerMoveResult> {
    const moveId = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          roomId: string;
          difficulty: string;
          startWord: string;
          targetWord: string;
          optimalDistance: number | null;
          maxJumps: number;
          status: string;
          turnOrder: string[];
          currentTurnIndex: number;
          currentTurnPlayerId: string;
          turnVersion: number;
          totalMoves: number;
        }>
      >`SELECT "id", "roomId", "difficulty", "startWord", "targetWord", "optimalDistance", "maxJumps", "status", "turnOrder", "currentTurnIndex", "currentTurnPlayerId", "turnVersion", "totalMoves" FROM "MultiplayerGame" WHERE "id" = ${input.gameId} FOR UPDATE`;

      if (locked.length === 0) {
        throw new MultiplayerDomainError('GAME_NOT_FOUND', 404, 'Partida não encontrada.');
      }

      const g = locked[0];
      const existingMoves = await tx.roomMove.findMany({
        where: { gameId: g.id },
        orderBy: { moveNumber: 'asc' },
        select: { word: true },
      });

      const adv = validateAndAdvanceState({
        difficulty: g.difficulty as DifficultyId,
        startWord: g.startWord,
        targetWord: g.targetWord,
        optimalDistance: g.optimalDistance,
        maxJumps: g.maxJumps,
        status: g.status,
        turnOrder: g.turnOrder,
        currentTurnIndex: g.currentTurnIndex,
        currentTurnPlayerId: g.currentTurnPlayerId,
        turnVersion: g.turnVersion,
        totalMoves: g.totalMoves,
        existingMoveWords: existingMoves.map((m) => m.word),
        playerId: input.playerId,
        rawWord: input.word,
        expectedTurnVersion: input.expectedTurnVersion,
        graph: input.graph,
      });

      const now = new Date();
      const createdMove = await tx.roomMove.create({
        data: {
          gameId: g.id,
          playerId: input.playerId,
          word: adv.canonicalWord,
          normalizedWord: adv.normalizedWord,
          moveNumber: adv.nextTotalMoves,
          turnVersion: g.turnVersion,
        },
      });

      await tx.multiplayerGame.update({
        where: { id: g.id },
        data: {
          totalMoves: adv.nextTotalMoves,
          turnVersion: adv.nextTurnVersion,
          currentTurnIndex: adv.nextTurnIndex,
          currentTurnPlayerId: adv.nextTurnPlayerId,
          turnStartedAt: now,
          ...(adv.outcome === 'won'
            ? {
                status: 'finished',
                result: 'won',
                winnerPlayerId: input.playerId,
                finishedAt: now,
              }
            : adv.outcome === 'no_winner'
              ? {
                  status: 'finished',
                  result: 'no_winner',
                  finishedAt: now,
                }
              : {}),
        },
      });

      if (adv.outcome !== 'continue') {
        await tx.room.update({
          where: { id: g.roomId },
          data: { status: 'finished', updatedAt: now },
        });
      }

      return { moveId: createdMove.id, outcome: adv.outcome };
    });

    const game = await this.fetchPublicGame(input.gameId);
    if (!game) {
      throw new MultiplayerDomainError('GAME_NOT_FOUND', 404, 'Partida não encontrada.');
    }
    const move = game.moves.find((m) => m.id === moveId.moveId)!;
    return { game, move, outcome: moveId.outcome };
  }

  async advanceTurnOnTimeout(
    gameId: string,
    disconnectedPlayerId: string,
    expectedTurnVersion: number
  ): Promise<PublicMultiplayerGame | null> {
    const advanced = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          roomId: string;
          status: string;
          turnOrder: string[];
          currentTurnIndex: number;
          currentTurnPlayerId: string;
          turnVersion: number;
        }>
      >`SELECT "id", "roomId", "status", "turnOrder", "currentTurnIndex", "currentTurnPlayerId", "turnVersion" FROM "MultiplayerGame" WHERE "id" = ${gameId} FOR UPDATE`;

      if (locked.length === 0) return false;
      const g = locked[0];
      if (
        g.status !== 'active' ||
        g.currentTurnPlayerId !== disconnectedPlayerId ||
        g.turnVersion !== expectedTurnVersion
      ) {
        return false;
      }

      const roomPlayers = await tx.roomPlayer.findMany({
        where: { roomId: g.roomId },
      });
      const connectedSet = new Set(
        roomPlayers.filter((p) => p.status === 'connected').map((p) => p.playerId)
      );

      if (connectedSet.has(disconnectedPlayerId) || connectedSet.size === 0) {
        return false;
      }

      let nextIdx = g.currentTurnIndex;
      let found = false;
      for (let step = 1; step <= g.turnOrder.length; step++) {
        const candidateIdx = (g.currentTurnIndex + step) % g.turnOrder.length;
        if (connectedSet.has(g.turnOrder[candidateIdx])) {
          nextIdx = candidateIdx;
          found = true;
          break;
        }
      }

      if (!found) return false;

      await tx.multiplayerGame.update({
        where: { id: g.id },
        data: {
          currentTurnIndex: nextIdx,
          currentTurnPlayerId: g.turnOrder[nextIdx],
          turnVersion: g.turnVersion + 1,
          turnStartedAt: new Date(),
        },
      });
      return true;
    });

    if (!advanced) return null;
    return this.fetchPublicGame(gameId);
  }

  async syncConnectionState(
    gameId: string,
    playerId: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ game: PublicMultiplayerGame; changed: boolean; pausedOrResumed: boolean } | null> {
    const res = await this.prisma.$transaction(async (tx) => {
      const lockedGames = await tx.$queryRaw<Array<{ id: string; roomId: string; status: string }>>`
        SELECT "id", "roomId", "status" FROM "MultiplayerGame" WHERE "id" = ${gameId} FOR UPDATE
      `;
      if (lockedGames.length === 0 || lockedGames[0].status === 'finished') return null;
      const game = lockedGames[0];

      const rp = await tx.roomPlayer.findUnique({
        where: { roomId_playerId: { roomId: game.roomId, playerId } },
      });
      if (!rp || rp.status === 'left') return null;

      const changed = rp.status !== status;
      if (changed) {
        await tx.roomPlayer.update({
          where: { id: rp.id },
          data: { status, lastSeenAt: new Date() },
        });
      }

      const allRp = await tx.roomPlayer.findMany({ where: { roomId: game.roomId } });
      const anyConnected = allRp.some(
        (p) => (p.playerId === playerId ? status : p.status) === 'connected'
      );

      let pausedOrResumed = false;
      if (!anyConnected && game.status === 'active') {
        await tx.multiplayerGame.update({
          where: { id: game.id },
          data: { status: 'paused' },
        });
        pausedOrResumed = true;
      } else if (anyConnected && game.status === 'paused') {
        await tx.multiplayerGame.update({
          where: { id: game.id },
          data: { status: 'active', turnStartedAt: new Date() },
        });
        pausedOrResumed = true;
      }

      return { changed, pausedOrResumed };
    });

    if (!res) return null;
    const loaded = await this.fetchPublicGame(gameId);
    if (!loaded) return null;
    return { game: loaded, ...res };
  }

  async listActiveGamesWithDisconnectedTurn(): Promise<ActiveDisconnectRecoveryItem[]> {
    const activeGames = await this.prisma.multiplayerGame.findMany({
      where: { status: 'active' },
      include: {
        room: { include: { players: true } },
      },
    });

    const items: ActiveDisconnectRecoveryItem[] = [];
    for (const g of activeGames) {
      const turnPlayer = g.room.players.find((p) => p.playerId === g.currentTurnPlayerId);
      if (turnPlayer && turnPlayer.status === 'disconnected') {
        items.push({
          gameId: g.id,
          currentTurnPlayerId: g.currentTurnPlayerId,
          turnVersion: g.turnVersion,
          turnStartedAt: g.turnStartedAt,
        });
      }
    }
    return items;
  }
}

export class InMemoryMultiplayerStore implements MultiplayerStore {
  private readonly games = new Map<
    string,
    {
      id: string;
      roomId: string;
      roomCode: string;
      difficulty: DifficultyId;
      startWord: string;
      targetWord: string;
      optimalDistance: number | null;
      maxJumps: number;
      status: MultiplayerGameStatus;
      result: MultiplayerGameResult;
      turnOrder: string[];
      currentTurnIndex: number;
      currentTurnPlayerId: string;
      turnVersion: number;
      totalMoves: number;
      winnerPlayerId: string | null;
      turnStartedAt: Date;
      startedAt: Date;
      finishedAt: Date | null;
      moves: Array<{
        id: number;
        playerId: string;
        word: string;
        moveNumber: number;
        turnVersion: number;
        createdAt: Date;
      }>;
    }
  >();
  private nextMoveId = 1;

  constructor(
    private readonly roomSnapshotLookup: (code: string) => Promise<{
      id: string;
      code: string;
      hostPlayerId: string;
      status: string;
      difficulty: DifficultyId;
      participants: Array<{
        playerId: string;
        nickname: string;
        avatarId: PlayerAvatarId;
        role: RoomPlayerRole;
        status: RoomPlayerStatus;
      }>;
    } | null>,
    private readonly roomStatusUpdater?: (code: string, status: string) => void
  ) {}

  private async toPublic(
    g: NonNullable<ReturnType<typeof this.games.get>>
  ): Promise<PublicMultiplayerGame> {
    const room = await this.roomSnapshotLookup(g.roomCode);
    const participantsMap = new Map((room?.participants ?? []).map((p) => [p.playerId, p]));

    return buildPublicMultiplayerGame({
      ...g,
      moves: g.moves.map((m) => {
        const p = participantsMap.get(m.playerId);
        return {
          ...m,
          player: {
            nickname: p?.nickname ?? 'Jogador',
            avatarId: p?.avatarId ?? 'owl',
          },
        };
      }),
      roomPlayers: (room?.participants ?? []).map((p) => ({
        playerId: p.playerId,
        role: p.role,
        status: p.status,
        player: { nickname: p.nickname, avatarId: p.avatarId },
      })),
    });
  }

  async startGame(input: StartMultiplayerGameInput): Promise<PublicMultiplayerGame> {
    const room = await this.roomSnapshotLookup(input.roomCode);
    if (!room) {
      throw new MultiplayerDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
    }
    if (room.hostPlayerId !== input.hostPlayerId) {
      throw new MultiplayerDomainError(
        'FORBIDDEN_HOST_ONLY',
        403,
        'Apenas o anfitrião pode iniciar a partida.'
      );
    }
    if (room.status !== 'waiting' && room.status !== 'starting') {
      throw new MultiplayerDomainError(
        'ROOM_INVALID_STATE',
        409,
        'A sala não está pronta para iniciar.'
      );
    }
    if (room.participants.length < 2) {
      throw new MultiplayerDomainError(
        'NOT_ENOUGH_PLAYERS',
        400,
        'São necessários pelo menos 2 jogadores para iniciar.'
      );
    }
    if (!room.participants.every((p) => p.status === 'connected')) {
      throw new MultiplayerDomainError(
        'PLAYERS_NOT_CONNECTED',
        409,
        'Todos os participantes precisam estar conectados.'
      );
    }

    const drawn = drawChallengeForRoom(input.generator, input.graph, room.difficulty);
    const turnOrder = room.participants.map((p) => p.playerId);
    const now = new Date();
    const game = {
      id: crypto.randomUUID(),
      roomId: room.id,
      roomCode: room.code,
      difficulty: room.difficulty,
      startWord: drawn.startWord,
      targetWord: drawn.targetWord,
      optimalDistance: drawn.optimalDistance,
      maxJumps: drawn.maxJumps,
      status: 'active' as MultiplayerGameStatus,
      result: null as MultiplayerGameResult,
      turnOrder,
      currentTurnIndex: 0,
      currentTurnPlayerId: turnOrder[0],
      turnVersion: 1,
      totalMoves: 0,
      winnerPlayerId: null,
      turnStartedAt: now,
      startedAt: now,
      finishedAt: null,
      moves: [],
    };
    this.games.set(game.id, game);
    this.roomStatusUpdater?.(room.code, 'in_progress');
    return this.toPublic(game);
  }

  async getGameById(
    gameId: string,
    requesterPlayerId: string
  ): Promise<PublicMultiplayerGame | null> {
    const g = this.games.get(gameId);
    if (!g) return null;
    if (!g.turnOrder.includes(requesterPlayerId)) {
      throw new MultiplayerDomainError(
        'PLAYER_NOT_IN_GAME',
        403,
        'Você não faz parte desta partida.'
      );
    }
    return this.toPublic(g);
  }

  async getLatestGameByRoomCode(
    roomCode: string,
    requesterPlayerId: string
  ): Promise<PublicMultiplayerGame | null> {
    const matches = Array.from(this.games.values())
      .filter((g) => g.roomCode === roomCode)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    if (matches.length === 0) return null;
    return this.getGameById(matches[0].id, requesterPlayerId);
  }

  async submitMove(input: SubmitMultiplayerMoveInput): Promise<SubmitMultiplayerMoveResult> {
    const g = this.games.get(input.gameId);
    if (!g) {
      throw new MultiplayerDomainError('GAME_NOT_FOUND', 404, 'Partida não encontrada.');
    }

    const adv = validateAndAdvanceState({
      difficulty: g.difficulty,
      startWord: g.startWord,
      targetWord: g.targetWord,
      optimalDistance: g.optimalDistance,
      maxJumps: g.maxJumps,
      status: g.status,
      turnOrder: g.turnOrder,
      currentTurnIndex: g.currentTurnIndex,
      currentTurnPlayerId: g.currentTurnPlayerId,
      turnVersion: g.turnVersion,
      totalMoves: g.totalMoves,
      existingMoveWords: g.moves.map((m) => m.word),
      playerId: input.playerId,
      rawWord: input.word,
      expectedTurnVersion: input.expectedTurnVersion,
      graph: input.graph,
    });

    const now = new Date();
    const moveRecord = {
      id: this.nextMoveId++,
      playerId: input.playerId,
      word: adv.canonicalWord,
      moveNumber: adv.nextTotalMoves,
      turnVersion: g.turnVersion,
      createdAt: now,
    };
    g.moves.push(moveRecord);
    g.totalMoves = adv.nextTotalMoves;
    g.turnVersion = adv.nextTurnVersion;
    g.currentTurnIndex = adv.nextTurnIndex;
    g.currentTurnPlayerId = adv.nextTurnPlayerId;
    g.turnStartedAt = now;

    if (adv.outcome === 'won') {
      g.status = 'finished';
      g.result = 'won';
      g.winnerPlayerId = input.playerId;
      g.finishedAt = now;
      this.roomStatusUpdater?.(g.roomCode, 'finished');
    } else if (adv.outcome === 'no_winner') {
      g.status = 'finished';
      g.result = 'no_winner';
      g.finishedAt = now;
      this.roomStatusUpdater?.(g.roomCode, 'finished');
    }

    const pub = await this.toPublic(g);
    const pubMove = pub.moves.find((m) => m.id === moveRecord.id)!;
    return { game: pub, move: pubMove, outcome: adv.outcome };
  }

  async advanceTurnOnTimeout(
    gameId: string,
    disconnectedPlayerId: string,
    expectedTurnVersion: number
  ): Promise<PublicMultiplayerGame | null> {
    const g = this.games.get(gameId);
    if (
      !g ||
      g.status !== 'active' ||
      g.currentTurnPlayerId !== disconnectedPlayerId ||
      g.turnVersion !== expectedTurnVersion
    ) {
      return null;
    }

    const room = await this.roomSnapshotLookup(g.roomCode);
    const connectedSet = new Set(
      (room?.participants ?? []).filter((p) => p.status === 'connected').map((p) => p.playerId)
    );
    if (connectedSet.has(disconnectedPlayerId) || connectedSet.size === 0) return null;

    for (let step = 1; step <= g.turnOrder.length; step++) {
      const idx = (g.currentTurnIndex + step) % g.turnOrder.length;
      if (connectedSet.has(g.turnOrder[idx])) {
        g.currentTurnIndex = idx;
        g.currentTurnPlayerId = g.turnOrder[idx];
        g.turnVersion += 1;
        g.turnStartedAt = new Date();
        return this.toPublic(g);
      }
    }
    return null;
  }

  async syncConnectionState(
    gameId: string,
    playerId: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ game: PublicMultiplayerGame; changed: boolean; pausedOrResumed: boolean } | null> {
    const g = this.games.get(gameId);
    if (!g || g.status === 'finished') return null;
    const pub = await this.toPublic(g);
    return { game: pub, changed: true, pausedOrResumed: false };
  }

  async listActiveGamesWithDisconnectedTurn(): Promise<ActiveDisconnectRecoveryItem[]> {
    return [];
  }
}
