import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ChallengeGenerator, WordGraph } from '@chegar/game-engine';
import { extractPlayerToken } from '../players/playerAuth.js';
import type { PlayerStore, PublicPlayer } from '../players/playerStore.js';
import type { RoomStore } from '../rooms/roomStore.js';
import type { RoomSseHub } from '../rooms/roomSseHub.js';
import { isValidRoomCode, normalizeRoomCode } from '../rooms/roomTypes.js';
import type { PrismaDuelStore } from './duelStore.js';
import type { DuelSseHub } from './duelSseHub.js';
import { DuelDomainError } from './duelTypes.js';

async function authenticatePlayer(
  request: FastifyRequest,
  reply: FastifyReply,
  playerStore: PlayerStore,
  allowQueryToken = false
): Promise<PublicPlayer | null> {
  let token = extractPlayerToken(request);
  if (!token && allowQueryToken) {
    const q = request.query as { token?: unknown } | undefined;
    if (typeof q?.token === 'string' && q.token.trim().length >= 16) {
      token = q.token.trim();
    }
  }

  if (!token) {
    await reply.status(401).send({
      code: 'PLAYER_TOKEN_MISSING',
      message: 'Token de identidade do jogador ausente.',
    });
    return null;
  }

  const player = await playerStore.findByToken(token);
  if (!player) {
    await reply.status(401).send({
      code: 'PLAYER_TOKEN_INVALID',
      message: 'Identidade de jogador não encontrada ou token inválido.',
    });
    return null;
  }

  return player;
}

function handleDuelError(reply: FastifyReply, err: unknown) {
  if (err instanceof DuelDomainError) {
    return reply.status(err.httpStatus).send({
      code: err.code,
      ...(err.reasonCode ? { reasonCode: err.reasonCode } : {}),
      message: err.message,
    });
  }
  throw err;
}

export function registerDuelRoutes(
  app: FastifyInstance,
  deps: {
    playerStore: PlayerStore;
    roomStore: RoomStore;
    roomSseHub: RoomSseHub;
    duelStore: PrismaDuelStore | null;
    duelSseHub: DuelSseHub;
    generator: ChallengeGenerator;
    graph: WordGraph;
    allowedOrigins: string[];
    roundDurationSeconds?: number;
  }
): void {
  const {
    playerStore,
    roomStore,
    roomSseHub,
    duelStore,
    duelSseHub,
    generator,
    graph,
    allowedOrigins,
    roundDurationSeconds,
  } = deps;

  app.post<{ Params: { code: string } }>(
    '/api/v1/rooms/:code/duel/start',
    async (request, reply) => {
      if (!duelStore) {
        return reply.status(503).send({
          code: 'DUEL_UNAVAILABLE',
          message: 'Duelo requer banco de dados PostgreSQL.',
        });
      }
      const player = await authenticatePlayer(request, reply, playerStore);
      if (!player) return;

      const code = normalizeRoomCode(request.params.code);
      if (!isValidRoomCode(code)) {
        return reply.status(400).send({
          code: 'INVALID_ROOM_CODE',
          message: 'Código de sala inválido.',
        });
      }

      try {
        const duel = await duelStore.startDuel({
          roomCode: code,
          hostPlayerId: player.id,
          generator,
          graph,
          roundDurationSeconds,
        });

        const updatedRoom = await roomStore.getRoomByCode(code);
        if (duel.currentRound) {
          duelSseHub.scheduleRoundTimer({
            duelId: duel.id,
            roundId: duel.currentRound.id,
            endsAt: new Date(duel.currentRound.endsAt),
            store: duelStore,
            generator,
            graph,
            roomStore,
            roomSseHub,
            roomCode: code,
          });
        }

        roomSseHub.broadcast(code, 'room_updated', {
          room: updatedRoom,
          duelId: duel.id,
          event: 'duel_started',
        });
        await duelSseHub.broadcastPersonalized(duel.id, 'duel_started', duelStore);

        const prevDuelId = await duelStore.getPreviousDuelId(code, duel.id);
        if (prevDuelId) {
          // Notifica participantes que ainda estejam na tela de vitória do duelo anterior (Revanche)
          await duelSseHub.broadcastPersonalized(prevDuelId, 'duel_started', duelStore, {}, duel.id);
        }

        return reply.status(201).send({ duel, room: updatedRoom });
      } catch (err) {
        return handleDuelError(reply, err);
      }
    }
  );

  app.get<{ Params: { code: string } }>('/api/v1/rooms/:code/duel', async (request, reply) => {
    if (!duelStore) {
      return reply.status(503).send({
        code: 'DUEL_UNAVAILABLE',
        message: 'Duelo requer banco de dados PostgreSQL.',
      });
    }
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const code = normalizeRoomCode(request.params.code);
    if (!isValidRoomCode(code)) {
      return reply.status(400).send({
        code: 'INVALID_ROOM_CODE',
        message: 'Código de sala inválido.',
      });
    }

    try {
      const duel = await duelStore.getLatestDuelByRoomCode(code, player.id);
      if (!duel) {
        return reply.status(404).send({
          code: 'DUEL_NOT_FOUND',
          message: 'Nenhum duelo encontrado para esta sala.',
        });
      }
      return { duel };
    } catch (err) {
      return handleDuelError(reply, err);
    }
  });

  app.get<{ Params: { duelId: string } }>('/api/v1/duels/:duelId', async (request, reply) => {
    if (!duelStore) {
      return reply.status(503).send({
        code: 'DUEL_UNAVAILABLE',
        message: 'Duelo requer banco de dados PostgreSQL.',
      });
    }
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    try {
      const duel = await duelStore.getDuelForPlayer(request.params.duelId, player.id);
      if (!duel) {
        return reply.status(404).send({
          code: 'DUEL_NOT_FOUND',
          message: 'Duelo não encontrado.',
        });
      }
      return { duel };
    } catch (err) {
      return handleDuelError(reply, err);
    }
  });

  app.post<{
    Params: { duelId: string };
    Body: { word?: unknown };
  }>('/api/v1/duels/:duelId/moves', async (request, reply) => {
    if (!duelStore) {
      return reply.status(503).send({
        code: 'DUEL_UNAVAILABLE',
        message: 'Duelo requer banco de dados PostgreSQL.',
      });
    }
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const { word } = request.body ?? {};
    if (typeof word !== 'string') {
      return reply.status(400).send({
        code: 'INVALID_MOVE',
        message: 'Informe a palavra da jogada.',
      });
    }

    try {
      const result = await duelStore.submitDuelMove({
        duelId: request.params.duelId,
        playerId: player.id,
        word,
        graph,
      });

      if (result.outcome === 'round_expired') {
        duelSseHub.clearRoundTimer(result.duel.id);
        if (result.duelFinished) {
          await duelSseHub.broadcastPersonalized(result.duel.id, 'duel_finished', duelStore);
        } else {
          await duelSseHub.broadcastPersonalized(
            result.duel.id,
            'duel_round_finished',
            duelStore
          );
          duelSseHub.scheduleNextRound({
            duelId: result.duel.id,
            store: duelStore,
            generator,
            graph,
            roomStore,
            roomSseHub,
            roomCode: result.duel.roomCode,
          });
        }
        return reply.status(409).send({
          code: 'ROUND_FINISHED',
          message: 'O tempo do desafio encerrou.',
          duel: result.duel,
        });
      }

      if (result.outcome === 'invalid_move') {
        return reply.status(422).send({
          code: 'INVALID_MOVE',
          reasonCode: result.errorCode,
          message: result.message ?? 'Jogada inválida.',
          duel: result.duel,
        });
      }

      if (result.outcome === 'solved') {
        await duelSseHub.broadcastPersonalized(result.duel.id, 'duel_player_solved', duelStore, {
          playerId: player.id,
          earnedPoints: result.earnedPoints,
        });

        if (result.duelFinished) {
          duelSseHub.clearRoundTimer(result.duel.id);
          duelSseHub.clearNextRoundTimer(result.duel.id);
          await duelSseHub.broadcastPersonalized(result.duel.id, 'duel_finished', duelStore);
          const updatedRoom = await roomStore.getRoomByCode(result.duel.roomCode);
          if (updatedRoom) {
            roomSseHub.broadcast(result.duel.roomCode, 'room_updated', {
              room: updatedRoom,
              event: 'duel_finished',
            });
          }
        } else if (result.roundFinished) {
          duelSseHub.clearRoundTimer(result.duel.id);
          await duelSseHub.broadcastPersonalized(
            result.duel.id,
            'duel_round_finished',
            duelStore
          );
          duelSseHub.scheduleNextRound({
            duelId: result.duel.id,
            store: duelStore,
            generator,
            graph,
            roomStore,
            roomSseHub,
            roomCode: result.duel.roomCode,
          });
        }
      }

      return {
        accepted: true,
        outcome: result.outcome,
        earnedPoints: result.earnedPoints ?? 0,
        duel: result.duel,
      };
    } catch (err) {
      return handleDuelError(reply, err);
    }
  });

  app.get<{ Params: { duelId: string } }>(
    '/api/v1/duels/:duelId/events',
    async (request, reply) => {
      if (!duelStore) {
        return reply.status(503).send({
          code: 'DUEL_UNAVAILABLE',
          message: 'Duelo requer banco de dados PostgreSQL.',
        });
      }
      const player = await authenticatePlayer(request, reply, playerStore, true);
      if (!player) return;

      try {
        const duel = await duelStore.getDuelForPlayer(request.params.duelId, player.id);
        if (!duel) {
          return reply.status(404).send({
            code: 'DUEL_NOT_FOUND',
            message: 'Duelo não encontrado.',
          });
        }

        const origin = request.headers.origin;
        const corsOrigin = origin && allowedOrigins.includes(origin) ? origin : undefined;

        duelSseHub.subscribe({
          duel,
          playerId: player.id,
          request,
          reply,
          store: duelStore,
          corsOrigin,
        });
      } catch (err) {
        return handleDuelError(reply, err);
      }
    }
  );

  app.get('/api/v1/players/me/duel-stats', async (request, reply) => {
    if (!duelStore) {
      return reply.status(503).send({
        code: 'DUEL_UNAVAILABLE',
        message: 'Estatísticas indisponíveis sem PostgreSQL.',
      });
    }
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const stats = await duelStore.getPlayerDuelStats(player.id);
    return { stats };
  });
}
