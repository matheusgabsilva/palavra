import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ChallengeGenerator, WordGraph } from '@chegar/game-engine';
import { extractPlayerToken } from '../players/playerAuth.js';
import type { PlayerStore, PublicPlayer } from '../players/playerStore.js';
import type { RoomStore } from '../rooms/roomStore.js';
import type { RoomSseHub } from '../rooms/roomSseHub.js';
import { isValidRoomCode, isValidSeriesFormat, normalizeRoomCode } from '../rooms/roomTypes.js';
import type { MultiplayerStore } from './multiplayerStore.js';
import type { MultiplayerSseHub } from './multiplayerSseHub.js';
import { MultiplayerDomainError } from './multiplayerTypes.js';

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

function handleMultiplayerError(reply: FastifyReply, err: unknown) {
  if (err instanceof MultiplayerDomainError) {
    return reply.status(err.httpStatus).send({
      code: err.code,
      ...(err.reasonCode ? { reasonCode: err.reasonCode } : {}),
      message: err.message,
    });
  }
  throw err;
}

export function registerMultiplayerRoutes(
  app: FastifyInstance,
  deps: {
    playerStore: PlayerStore;
    roomStore: RoomStore;
    roomSseHub: RoomSseHub;
    multiplayerStore: MultiplayerStore;
    multiplayerSseHub: MultiplayerSseHub;
    generator: ChallengeGenerator;
    graph: WordGraph;
    allowedOrigins: string[];
  }
): void {
  const {
    playerStore,
    roomStore,
    roomSseHub,
    multiplayerStore,
    multiplayerSseHub,
    generator,
    graph,
    allowedOrigins,
  } = deps;

  app.post<{ Params: { code: string } }>('/api/v1/rooms/:code/start', async (request, reply) => {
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
      const game = await multiplayerStore.startGame({
        roomCode: code,
        hostPlayerId: player.id,
        generator,
        graph,
      });

      const updatedRoom = await roomStore.getRoomByCode(code);
      // Notifica todos os participantes no lobby para entrarem na partida
      roomSseHub.broadcast(code, 'room_updated', {
        room: updatedRoom,
        gameId: game.id,
        event: 'game_started',
      });
      multiplayerSseHub.broadcast(game.id, 'game_started', { game });

      return reply.status(201).send({ game, room: updatedRoom });
    } catch (err) {
      return handleMultiplayerError(reply, err);
    }
  });

  app.post<{ Params: { code: string } }>(
    '/api/v1/rooms/:code/rounds/next',
    async (request, reply) => {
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
        const { game, previousGameId } = await multiplayerStore.startNextRound({
          roomCode: code,
          hostPlayerId: player.id,
          generator,
          graph,
        });

        const updatedRoom = await roomStore.getRoomByCode(code);
        roomSseHub.broadcast(code, 'room_updated', {
          room: updatedRoom,
          gameId: game.id,
          event: 'round_started',
        });
        if (previousGameId) {
          multiplayerSseHub.broadcast(previousGameId, 'round_started', { game });
        }
        multiplayerSseHub.broadcast(game.id, 'game_started', { game });

        return reply.status(201).send({ game, room: updatedRoom });
      } catch (err) {
        return handleMultiplayerError(reply, err);
      }
    }
  );

  app.post<{
    Params: { code: string };
    Body: { seriesFormat?: unknown };
  }>('/api/v1/rooms/:code/series/new', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const code = normalizeRoomCode(request.params.code);
    if (!isValidRoomCode(code)) {
      return reply.status(400).send({
        code: 'INVALID_ROOM_CODE',
        message: 'Código de sala inválido.',
      });
    }

    const { seriesFormat } = request.body ?? {};
    if (seriesFormat !== undefined && !isValidSeriesFormat(seriesFormat)) {
      return reply.status(400).send({
        code: 'INVALID_SERIES_FORMAT',
        message: 'Formato de série inválido. Use best_of_3, best_of_5 ou best_of_7.',
      });
    }

    try {
      const { game, previousGameId } = await multiplayerStore.startNewSeries({
        roomCode: code,
        hostPlayerId: player.id,
        seriesFormat: seriesFormat as never,
        generator,
        graph,
      });

      const updatedRoom = await roomStore.getRoomByCode(code);
      roomSseHub.broadcast(code, 'room_updated', {
        room: updatedRoom,
        gameId: game.id,
        event: 'series_started',
      });
      if (previousGameId) {
        multiplayerSseHub.broadcast(previousGameId, 'series_started', { game });
        multiplayerSseHub.broadcast(previousGameId, 'round_started', { game });
      }
      multiplayerSseHub.broadcast(game.id, 'game_started', { game });

      return reply.status(201).send({ game, room: updatedRoom });
    } catch (err) {
      return handleMultiplayerError(reply, err);
    }
  });

  app.get<{ Params: { code: string } }>(
    '/api/v1/rooms/:code/series',
    async (request, reply) => {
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
        const series = await multiplayerStore.getLatestSeriesByRoomCode(code, player.id);
        if (!series) {
          return reply.status(404).send({
            code: 'SERIES_NOT_FOUND',
            message: 'Nenhuma série encontrada para esta sala.',
          });
        }
        return { series };
      } catch (err) {
        return handleMultiplayerError(reply, err);
      }
    }
  );

  app.get<{ Params: { code: string } }>('/api/v1/rooms/:code/game', async (request, reply) => {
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
      const game = await multiplayerStore.getLatestGameByRoomCode(code, player.id);
      if (!game) {
        return reply.status(404).send({
          code: 'GAME_NOT_FOUND',
          message: 'Nenhuma partida encontrada para esta sala.',
        });
      }
      return { game };
    } catch (err) {
      return handleMultiplayerError(reply, err);
    }
  });

  app.post<{
    Params: { gameId: string };
    Body: { word?: unknown; turnVersion?: unknown };
  }>('/api/v1/games/:gameId/moves', async (request, reply) => {
    const player = await authenticatePlayer(request, reply, playerStore);
    if (!player) return;

    const { word, turnVersion } = request.body ?? {};
    if (typeof word !== 'string') {
      return reply.status(400).send({
        code: 'INVALID_MOVE',
        message: 'Informe a palavra da jogada.',
      });
    }
    if (typeof turnVersion !== 'number' || !Number.isInteger(turnVersion)) {
      return reply.status(400).send({
        code: 'STALE_TURN_VERSION',
        message: 'Informe a versão atual do turno (turnVersion).',
      });
    }

    try {
      const result = await multiplayerStore.submitMove({
        gameId: request.params.gameId,
        playerId: player.id,
        word,
        expectedTurnVersion: turnVersion,
        graph,
      });

      multiplayerSseHub.clearTurnTimer(result.game.id);
      multiplayerSseHub.broadcast(result.game.id, 'move_submitted', {
        game: result.game,
        move: result.move,
      });

      if (result.outcome === 'won') {
        multiplayerSseHub.broadcast(result.game.id, 'game_won', { game: result.game });
        multiplayerSseHub.broadcast(result.game.id, 'game_finished', { game: result.game });
        if (result.game.series?.status === 'finished') {
          multiplayerSseHub.broadcast(result.game.id, 'series_finished', {
            game: result.game,
            series: result.game.series,
          });
          const updatedRoom = await roomStore.getRoomByCode(result.game.roomCode);
          if (updatedRoom) {
            roomSseHub.broadcast(result.game.roomCode, 'room_updated', {
              room: updatedRoom,
              event: 'series_finished',
            });
          }
        }
      } else if (result.outcome === 'no_winner') {
        multiplayerSseHub.broadcast(result.game.id, 'game_finished', { game: result.game });
      } else {
        multiplayerSseHub.broadcast(result.game.id, 'turn_changed', { game: result.game });
      }

      return { accepted: true, game: result.game, move: result.move };
    } catch (err) {
      if (err instanceof MultiplayerDomainError) {
        multiplayerSseHub.sendToPlayer(request.params.gameId, player.id, 'move_rejected', {
          code: err.code,
          reasonCode: err.reasonCode,
          message: err.message,
        });
      }
      return handleMultiplayerError(reply, err);
    }
  });

  app.get<{ Params: { gameId: string } }>(
    '/api/v1/games/:gameId/events',
    async (request, reply) => {
      const player = await authenticatePlayer(request, reply, playerStore, true);
      if (!player) return;

      try {
        const game = await multiplayerStore.getGameById(request.params.gameId, player.id);
        if (!game) {
          return reply.status(404).send({
            code: 'GAME_NOT_FOUND',
            message: 'Partida não encontrada.',
          });
        }

        const origin = request.headers.origin;
        const corsOrigin = origin && allowedOrigins.includes(origin) ? origin : undefined;

        multiplayerSseHub.subscribe({
          game,
          playerId: player.id,
          request,
          reply,
          store: multiplayerStore,
          corsOrigin,
        });
      } catch (err) {
        return handleMultiplayerError(reply, err);
      }
    }
  );
}
