import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { PrismaClient } from '@prisma/client';
import {
  ChallengeGenerator,
  DIFFICULTIES,
  DIFFICULTY_LIST,
  WordGraph,
  type DifficultyId,
} from '@chegar/game-engine';
import { InMemoryGameStore, type GameStore } from './modules/game/gameStore.js';
import {
  InMemoryPlayerStore,
  PrismaPlayerStore,
  type PlayerStore,
} from './modules/players/playerStore.js';
import { registerPlayerRoutes } from './modules/players/playerRoutes.js';
import {
  InMemoryRoomStore,
  PrismaRoomStore,
  type RoomStore,
} from './modules/rooms/roomStore.js';
import { RoomSseHub } from './modules/rooms/roomSseHub.js';
import { registerRoomRoutes } from './modules/rooms/roomRoutes.js';
import {
  InMemoryMultiplayerStore,
  PrismaMultiplayerStore,
  type MultiplayerStore,
} from './modules/multiplayer/multiplayerStore.js';
import { MultiplayerSseHub } from './modules/multiplayer/multiplayerSseHub.js';
import { registerMultiplayerRoutes } from './modules/multiplayer/multiplayerRoutes.js';
import { PrismaDuelStore } from './modules/duel/duelStore.js';
import { DuelSseHub } from './modules/duel/duelSseHub.js';
import { registerDuelRoutes } from './modules/duel/duelRoutes.js';
import { extractPlayerToken } from './modules/players/playerAuth.js';
import { loadAiConfig, type AiConfig } from './modules/ai/config.js';
import { GeminiAiProvider, type AiProvider } from './modules/ai/provider.js';
import { AiCurationService } from './modules/ai/curationService.js';
import { AdminCurationDataService } from './modules/ai/adminService.js';
import { registerAiAdminRoutes } from './modules/ai/adminRoutes.js';

export interface BuildAppOptions {
  graph: WordGraph;
  gameStore?: GameStore;
  playerStore?: PlayerStore;
  roomStore?: RoomStore;
  roomSseHub?: RoomSseHub;
  multiplayerStore?: MultiplayerStore;
  duelStore?: PrismaDuelStore | null;
  duelSseHub?: DuelSseHub;
  duelRoundDurationSeconds?: number;
  multiplayerSseHub?: MultiplayerSseHub;
  prisma?: PrismaClient | null;
  aiConfig?: AiConfig;
  aiProvider?: AiProvider;
  corsOrigin?: string;
  logger?: boolean;
  rateLimitMax?: number;
}

function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return ['http://localhost:5173'];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isValidDifficulty(value: unknown): value is DifficultyId {
  return typeof value === 'string' && value in DIFFICULTIES;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger
      ? {
          redact: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-admin-key"]',
            'req.headers["x-player-token"]',
          ],
        }
      : false,
  });

  const allowedOrigins = parseAllowedOrigins(options.corsOrigin);
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('Origem não permitida pelo CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // Headers de segurança HTTP
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    return payload;
  });

  // Rate limiting leve por IP (janela de 60s)
  const rateLimitWindowMs = 60_000;
  const defaultLimit = options.rateLimitMax ?? Number(process.env.RATE_LIMIT_MAX ?? 240);
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  app.addHook('onRequest', async (request, reply) => {
    const url = request.url.split('?')[0];
    if (url === '/health') return;

    const isSensitiveAdmin =
      url === '/api/v1/admin/auth/login' ||
      url === '/api/v1/admin/ai/curate-words' ||
      url === '/api/v1/admin/ai/evaluate-challenge';
    const isPlayerRegister = url === '/api/v1/players/register';
    const isRoomCreate = url === '/api/v1/rooms' && request.method === 'POST';

    const limit = isSensitiveAdmin
      ? Math.min(defaultLimit, 20)
      : isPlayerRegister || isRoomCreate
        ? Math.min(defaultLimit, 30)
        : defaultLimit;
    const bucketScope = isSensitiveAdmin
      ? 'admin'
      : isPlayerRegister
        ? 'player_register'
        : isRoomCreate
          ? 'room_create'
          : 'api';
    const key = `${request.ip}:${bucketScope}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + rateLimitWindowMs });
      return;
    }

    bucket.count++;
    if (bucket.count > limit) {
      return reply.status(429).send({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Muitas requisições. Aguarde um minuto e tente novamente.',
      });
    }
  });

  const generator = new ChallengeGenerator(options.graph, 500);
  const gameStore: GameStore = options.gameStore ?? new InMemoryGameStore();
  const playerStore: PlayerStore =
    options.playerStore ??
    (options.prisma ? new PrismaPlayerStore(options.prisma) : new InMemoryPlayerStore());
  const roomStore: RoomStore =
    options.roomStore ??
    (options.prisma
      ? new PrismaRoomStore(options.prisma)
      : new InMemoryRoomStore(async () => null));
  const roomSseHub = options.roomSseHub ?? new RoomSseHub();
  const multiplayerStore: MultiplayerStore =
    options.multiplayerStore ??
    (options.prisma
      ? new PrismaMultiplayerStore(options.prisma)
      : new InMemoryMultiplayerStore(async (code) => roomStore.getRoomByCode(code)));
  const multiplayerSseHub = options.multiplayerSseHub ?? new MultiplayerSseHub();
  const duelStore =
    options.duelStore !== undefined
      ? options.duelStore
      : options.prisma
        ? new PrismaDuelStore(options.prisma)
        : null;
  const duelSseHub = options.duelSseHub ?? new DuelSseHub(undefined, options.duelRoundDurationSeconds);

  app.addHook('onClose', async () => {
    roomSseHub.closeAll();
    multiplayerSseHub.closeAll();
    duelSseHub.closeAll();
  });
  const aiConfig = options.aiConfig ?? loadAiConfig();
  const aiProvider = options.aiProvider ?? new GeminiAiProvider(aiConfig);
  const curationService = new AiCurationService(
    aiProvider,
    aiConfig,
    options.prisma ?? null
  );
  const adminDataService = new AdminCurationDataService(options.prisma ?? null);

  registerAiAdminRoutes(app, {
    config: aiConfig,
    curationService,
    adminDataService,
    graph: options.graph,
  });

  registerPlayerRoutes(app, playerStore);
  registerRoomRoutes(app, {
    playerStore,
    roomStore,
    sseHub: roomSseHub,
    allowedOrigins,
    onParticipantLeft: async (roomCode, playerId) => {
      try {
        const latestGame = await multiplayerStore.getLatestGameByRoomCode(roomCode, playerId);
        if (latestGame && latestGame.status === 'active' && latestGame.currentTurnPlayerId === playerId) {
          const updated = await multiplayerStore.advanceTurnOnTimeout(
            latestGame.id,
            playerId,
            latestGame.turnVersion
          );
          if (updated) {
            multiplayerSseHub.clearTurnTimer(updated.id);
            multiplayerSseHub.broadcast(updated.id, 'turn_changed', {
              reason: 'player_left',
              game: updated,
            });
          }
        }
      } catch {
        // Ignora se não houver partida ativa para o participante
      }
    },
  });

  registerMultiplayerRoutes(app, {
    playerStore,
    roomStore,
    roomSseHub,
    multiplayerStore,
    multiplayerSseHub,
    generator,
    graph: options.graph,
    allowedOrigins,
  });

  registerDuelRoutes(app, {
    playerStore,
    roomStore,
    roomSseHub,
    duelStore,
    duelSseHub,
    generator,
    graph: options.graph,
    allowedOrigins,
    roundDurationSeconds: options.duelRoundDurationSeconds,
  });

  app.get('/health', async (_request, reply) => {
    let database: 'connected' | 'disconnected' | 'in_memory' = options.prisma
      ? 'connected'
      : 'in_memory';

    if (options.prisma) {
      try {
        await options.prisma.$queryRaw`SELECT 1`;
      } catch {
        database = 'disconnected';
        return reply.status(503).send({
          status: 'degraded',
          service: 'chegar-na-palavra-api',
          database,
          graphWords: options.graph.size,
          timestamp: new Date().toISOString(),
        });
      }
    }

    return {
      status: 'ok',
      service: 'chegar-na-palavra-api',
      database,
      graphWords: options.graph.size,
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/api/v1/difficulties', async () => {
    return {
      difficulties: DIFFICULTY_LIST,
    };
  });

  app.post<{
    Body: { startWord?: string; difficulty?: string };
  }>('/api/v1/challenges/validate-start', async (request, reply) => {
    const { startWord = '', difficulty } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        valid: false,
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const result = generator.validateStartWord(startWord, difficulty);
    return reply.status(result.valid ? 200 : 422).send(result);
  });

  app.post<{
    Body: {
      startWord?: string;
      difficulty?: string;
      previousTarget?: string;
      seed?: number;
    };
  }>('/api/v1/challenges/draw', async (request, reply) => {
    const { startWord = '', difficulty, previousTarget, seed } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const validation = generator.validateStartWord(startWord, difficulty);
    if (!validation.valid) {
      return reply.status(422).send(validation);
    }

    const drawn = generator.drawTarget(startWord, difficulty, {
      previousTarget,
      seed,
    });

    if (!drawn) {
      return reply.status(422).send({
        code: 'NO_ELIGIBLE_TARGETS',
        message: 'Não foi possível sortear um destino compatível.',
      });
    }

    // Nunca revelar optimalDistance antes da conclusão da partida
    return {
      difficulty: drawn.difficulty,
      wordLength: drawn.wordLength,
      maxJumps: drawn.maxJumps,
      startWord: drawn.startWord,
      targetWord: drawn.targetWord,
    };
  });

  app.post<{
    Body: { difficulty?: string; startWord?: string; targetWord?: string };
  }>('/api/v1/challenges/validate-custom', async (request, reply) => {
    const { difficulty, startWord = '', targetWord = '' } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        valid: false,
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const result = generator.validateCustomChallenge(startWord, targetWord, difficulty);
    if (!result.valid) {
      return reply.status(422).send(result);
    }

    // Nunca revelar optimalDistance antes da conclusão da partida
    return {
      valid: true,
      difficulty: result.difficulty,
      wordLength: result.wordLength,
      maxJumps: result.maxJumps,
      startWord: result.startWord,
      targetWord: result.targetWord,
      startTier: result.startTier,
      targetTier: result.targetTier,
      qualityScore: result.qualityScore,
      message: result.message,
    };
  });

  app.post<{
    Body: {
      difficulty?: string;
      previousStart?: string;
      previousTarget?: string;
      seed?: number;
    };
  }>('/api/v1/challenges/draw-auto', async (request, reply) => {
    const { difficulty, previousStart, previousTarget, seed } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const drawn = generator.drawAutoChallenge(difficulty, {
      previousStart,
      previousTarget,
      seed,
    });
    if (!drawn) {
      return reply.status(422).send({
        code: 'NO_ELIGIBLE_TARGETS',
        message: 'Não foi possível sortear um desafio automático para esta dificuldade.',
      });
    }

    return {
      difficulty: drawn.difficulty,
      wordLength: drawn.wordLength,
      maxJumps: drawn.maxJumps,
      startWord: drawn.startWord,
      targetWord: drawn.targetWord,
    };
  });

  app.post<{
    Body: { difficulty?: string; startWord?: string; targetWord?: string };
  }>('/api/v1/games', async (request, reply) => {
    const { difficulty, startWord = '', targetWord = '' } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const customValidation = generator.validateCustomChallenge(startWord, targetWord, difficulty);
    if (!customValidation.valid) {
      return reply.status(422).send({
        code: 'INVALID_CHALLENGE_PAIR',
        reasonCode: customValidation.code,
        field: customValidation.field,
        message: customValidation.message,
      });
    }

    const game = await gameStore.create({
      difficulty,
      startWord: customValidation.startWord,
      targetWord: customValidation.targetWord,
      optimalDistance: customValidation.optimalDistance,
    });

    return reply.status(201).send({ game });
  });

  app.get<{ Params: { id: string } }>('/api/v1/games/:id', async (request, reply) => {
    const game = await gameStore.get(request.params.id);
    if (game) {
      return { game };
    }

    const token = extractPlayerToken(request);
    if (token) {
      const player = await playerStore.findByToken(token);
      if (player) {
        try {
          const mpGame = await multiplayerStore.getGameById(request.params.id, player.id);
          if (mpGame) {
            return { game: mpGame };
          }
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          const httpStatus = (err as { httpStatus?: number })?.httpStatus;
          if (code && httpStatus) {
            return reply.status(httpStatus).send({
              code,
              message: err instanceof Error ? err.message : 'Acesso negado.',
            });
          }
        }
      }
    }

    return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
  });

  app.post<{
    Params: { id: string };
    Body: { word?: string };
  }>('/api/v1/games/:id/move', async (request, reply) => {
    const result = await gameStore.move(request.params.id, request.body?.word ?? '', options.graph);
    if (!result) {
      return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
    }
    return reply.status(result.accepted ? 200 : 422).send(result);
  });

  app.post<{ Params: { id: string } }>('/api/v1/games/:id/undo', async (request, reply) => {
    const game = await gameStore.undo(request.params.id);
    if (!game) {
      return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
    }
    return { game };
  });

  app.post<{ Params: { id: string } }>('/api/v1/games/:id/restart', async (request, reply) => {
    const game = await gameStore.restart(request.params.id);
    if (!game) {
      return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
    }
    return { game };
  });

  app.post<{ Params: { id: string } }>('/api/v1/games/:id/abandon', async (request, reply) => {
    const game = await gameStore.abandon(request.params.id);
    if (!game) {
      return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
    }
    return { game };
  });

  return app;
}
