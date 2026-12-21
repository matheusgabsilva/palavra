import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { extractPlayerToken } from '../players/playerAuth.js';
import type { PlayerStore, PublicPlayer } from '../players/playerStore.js';
import type { RoomStore } from './roomStore.js';
import type { RoomSseHub } from './roomSseHub.js';
import {
  isValidDifficulty,
  isValidDuelTargetMode,
  isValidMaxPlayers,
  isValidRoomCode,
  isValidSeriesFormat,
  isValidVisibility,
  normalizeRoomCode,
  RoomDomainError,
} from './roomTypes.js';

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

function handleRoomError(reply: FastifyReply, err: unknown) {
  if (err instanceof RoomDomainError) {
    return reply.status(err.httpStatus).send({
      code: err.code,
      message: err.message,
    });
  }
  throw err;
}

export function registerRoomRoutes(
  app: FastifyInstance,
  deps: {
    playerStore: PlayerStore;
    roomStore: RoomStore;
    sseHub: RoomSseHub;
    allowedOrigins: string[];
    onParticipantLeft?: (roomCode: string, playerId: string) => Promise<void>;
  }
): void {
  const { playerStore, roomStore, sseHub, allowedOrigins, onParticipantLeft } = deps;

  app.post<{
    Body: {
      visibility?: unknown;
      difficulty?: unknown;
      seriesFormat?: unknown;
      duelMode?: unknown;
      maxPlayers?: unknown;
    };
  }>('/api/v1/rooms', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const {
      visibility = 'private',
      difficulty = 'facil',
      seriesFormat = 'best_of_3',
      duelMode = 'classic',
      maxPlayers = 4,
    } = request.body ?? {};
    if (!isValidVisibility(visibility)) {
      return reply.status(400).send({
        code: 'INVALID_VISIBILITY',
        message: 'Visibilidade inválida. Use public ou private.',
      });
    }
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }
    if (!isValidSeriesFormat(seriesFormat)) {
      return reply.status(400).send({
        code: 'INVALID_SERIES_FORMAT',
        message: 'Formato de série inválido. Use best_of_3, best_of_5 ou best_of_7.',
      });
    }
    if (!isValidDuelTargetMode(duelMode)) {
      return reply.status(400).send({
        code: 'INVALID_DUEL_MODE',
        message: 'Modalidade de duelo inválida. Use quick, classic, competitive ou long.',
      });
    }
    if (!isValidMaxPlayers(maxPlayers)) {
      return reply.status(400).send({
        code: 'INVALID_MAX_PLAYERS',
        message: 'A quantidade máxima de participantes deve ser entre 2 e 8.',
      });
    }

    try {
      const room = await roomStore.createRoom({
        playerId: player.id,
        visibility,
        difficulty,
        seriesFormat,
        duelMode,
        maxPlayers,
      });
      return reply.status(201).send({ room });
    } catch (err) {
      return handleRoomError(reply, err);
    }
  });

  app.post<{
    Body: { code?: unknown };
  }>('/api/v1/rooms/join', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const code = normalizeRoomCode(request.body?.code);
    if (!isValidRoomCode(code)) {
      return reply.status(400).send({
        code: 'INVALID_ROOM_CODE',
        message: 'Código de sala inválido. Informe os 5 caracteres da sala.',
      });
    }

    try {
      const { room, eventType } = await roomStore.joinRoom(player.id, code);
      if (eventType !== 'none') {
        sseHub.broadcast(code, eventType, { playerId: player.id, room });
      }
      return { room };
    } catch (err) {
      return handleRoomError(reply, err);
    }
  });

  app.get<{ Params: { code: string } }>('/api/v1/rooms/:code', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const code = normalizeRoomCode(request.params.code);
    if (!isValidRoomCode(code)) {
      return reply.status(400).send({
        code: 'INVALID_ROOM_CODE',
        message: 'Código de sala inválido.',
      });
    }

    const room = await roomStore.getRoomByCode(code);
    if (!room) {
      return reply.status(404).send({
        code: 'ROOM_NOT_FOUND',
        message: 'Sala não encontrada.',
      });
    }

    return { room };
  });

  app.patch<{
    Params: { code: string };
    Body: {
      difficulty?: unknown;
      seriesFormat?: unknown;
      duelMode?: unknown;
      maxPlayers?: unknown;
      action?: unknown;
    };
  }>('/api/v1/rooms/:code', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const code = normalizeRoomCode(request.params.code);
    if (!isValidRoomCode(code)) {
      return reply.status(400).send({
        code: 'INVALID_ROOM_CODE',
        message: 'Código de sala inválido.',
      });
    }

    const { difficulty, seriesFormat, duelMode, maxPlayers, action } = request.body ?? {};
    if (difficulty !== undefined && !isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }
    if (seriesFormat !== undefined && !isValidSeriesFormat(seriesFormat)) {
      return reply.status(400).send({
        code: 'INVALID_SERIES_FORMAT',
        message: 'Formato de série inválido. Use best_of_3, best_of_5 ou best_of_7.',
      });
    }
    if (duelMode !== undefined && !isValidDuelTargetMode(duelMode)) {
      return reply.status(400).send({
        code: 'INVALID_DUEL_MODE',
        message: 'Modalidade de duelo inválida. Use quick, classic, competitive ou long.',
      });
    }
    if (maxPlayers !== undefined && !isValidMaxPlayers(maxPlayers)) {
      return reply.status(400).send({
        code: 'INVALID_MAX_PLAYERS',
        message: 'Quantidade máxima de participantes deve ser entre 2 e 8.',
      });
    }
    if (action !== undefined && action !== 'start_preparing' && action !== 'cancel') {
      return reply.status(400).send({
        code: 'INVALID_ACTION',
        message: 'Ação inválida.',
      });
    }

    try {
      const room = await roomStore.updateRoom({
        playerId: player.id,
        code,
        difficulty: difficulty as never,
        seriesFormat: seriesFormat as never,
        duelMode: duelMode as never,
        maxPlayers: maxPlayers as number | undefined,
        action: action as 'start_preparing' | 'cancel' | undefined,
      });

      if (room.status === 'cancelled') {
        sseHub.broadcast(code, 'room_cancelled', { room });
        sseHub.closeRoomStreams(code);
      } else {
        sseHub.broadcast(code, 'room_updated', { room });
      }

      return { room };
    } catch (err) {
      return handleRoomError(reply, err);
    }
  });

  app.post<{ Params: { code: string } }>('/api/v1/rooms/:code/leave', async (request, reply) => {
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
      const result = await roomStore.leaveRoom(player.id, code);
      sseHub.broadcast(code, 'player_left', { playerId: player.id, room: result.room });
      if (result.hostChanged) {
        sseHub.broadcast(code, 'host_changed', {
          newHostPlayerId: result.newHostPlayerId,
          room: result.room,
        });
      }
      if (result.roomCancelled) {
        sseHub.broadcast(code, 'room_cancelled', { room: result.room });
        sseHub.closeRoomStreams(code);
      }
      if (onParticipantLeft) {
        await onParticipantLeft(code, player.id);
      }
      return { room: result.room };
    } catch (err) {
      return handleRoomError(reply, err);
    }
  });

  app.get<{ Params: { code: string } }>(
    '/api/v1/rooms/:code/events',
    async (request, reply) => {
      const player = await authenticatePlayer(request, reply, playerStore, true);
      if (!player) return;

      const code = normalizeRoomCode(request.params.code);
      if (!isValidRoomCode(code)) {
        return reply.status(400).send({
          code: 'INVALID_ROOM_CODE',
          message: 'Código de sala inválido.',
        });
      }

      const room = await roomStore.getRoomByCode(code);
      if (!room) {
        return reply.status(404).send({
          code: 'ROOM_NOT_FOUND',
          message: 'Sala não encontrada.',
        });
      }
      if (room.status === 'cancelled' || room.status === 'finished') {
        return reply.status(409).send({
          code: 'ROOM_CLOSED',
          message: 'Esta sala já foi encerrada.',
        });
      }

      const isParticipant = room.participants.some((p) => p.playerId === player.id);
      if (!isParticipant) {
        return reply.status(403).send({
          code: 'NOT_A_PARTICIPANT',
          message: 'Entre na sala antes de assinar os eventos.',
        });
      }

      const origin = request.headers.origin;
      const corsOrigin = origin && allowedOrigins.includes(origin) ? origin : undefined;

      sseHub.subscribe({
        room,
        playerId: player.id,
        reply,
        roomStore,
        corsOrigin,
      });
    }
  );
}
