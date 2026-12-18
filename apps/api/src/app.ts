import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { PrismaClient } from '@prisma/client';
import {
  ChallengeGenerator,
  DIFFICULTIES,
  DIFFICULTY_LIST,
  findShortestPath,
  WordGraph,
  type DifficultyId,
} from '@chegar/game-engine';
import { InMemoryGameStore, type GameStore } from './modules/game/gameStore.js';
import { loadAiConfig, type AiConfig } from './modules/ai/config.js';
import { GeminiAiProvider, type AiProvider } from './modules/ai/provider.js';
import { AiCurationService } from './modules/ai/curationService.js';
import { AdminCurationDataService } from './modules/ai/adminService.js';
import { registerAiAdminRoutes } from './modules/ai/adminRoutes.js';

export interface BuildAppOptions {
  graph: WordGraph;
  gameStore?: GameStore;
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
  const defaultLimit = options.rateLimitMax ?? 120;
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  app.addHook('onRequest', async (request, reply) => {
    const url = request.url.split('?')[0];
    if (url === '/health') return;

    const isSensitiveAdmin =
      url === '/api/v1/admin/auth/login' ||
      url === '/api/v1/admin/ai/curate-words' ||
      url === '/api/v1/admin/ai/evaluate-challenge';

    const limit = isSensitiveAdmin ? Math.min(defaultLimit, 20) : defaultLimit;
    const key = `${request.ip}:${isSensitiveAdmin ? 'admin' : 'api'}`;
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
  }>('/api/v1/games', async (request, reply) => {
    const { difficulty, startWord = '', targetWord = '' } = request.body ?? {};
    if (!isValidDifficulty(difficulty)) {
      return reply.status(400).send({
        code: 'INVALID_DIFFICULTY',
        message: 'Dificuldade inválida.',
      });
    }

    const diffConfig = DIFFICULTIES[difficulty];
    const startValidation = generator.validateStartWord(startWord, difficulty);
    if (!startValidation.valid) {
      return reply.status(422).send(startValidation);
    }

    const bfs = findShortestPath(options.graph, startWord, targetWord, {
      maxDepth: diffConfig.maxJumps,
    });

    if (!bfs.found || bfs.distance <= 0 || bfs.distance > diffConfig.maxJumps) {
      return reply.status(422).send({
        code: 'INVALID_CHALLENGE_PAIR',
        message: 'O par de palavras não forma um desafio válido para esta dificuldade.',
      });
    }

    const game = await gameStore.create({
      difficulty,
      startWord: startValidation.canonical,
      targetWord: options.graph.getCanonical(targetWord) ?? targetWord.toLocaleUpperCase('pt-BR'),
      optimalDistance: bfs.distance,
    });

    return reply.status(201).send({ game });
  });

  app.get<{ Params: { id: string } }>('/api/v1/games/:id', async (request, reply) => {
    const game = await gameStore.get(request.params.id);
    if (!game) {
      return reply.status(404).send({ code: 'GAME_NOT_FOUND', message: 'Partida não encontrada.' });
    }
    return { game };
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
