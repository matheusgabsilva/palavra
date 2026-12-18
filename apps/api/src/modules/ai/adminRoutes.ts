import type { FastifyInstance } from 'fastify';
import { findShortestPath, WordGraph } from '@chegar/game-engine';
import {
  ADMIN_COOKIE_NAME,
  AdminSessionStore,
  authorizeAdminRequest,
  verifyAdminKey,
} from './adminAuth.js';
import type { AdminCurationDataService } from './adminService.js';
import type { AiConfig } from './config.js';
import type { AiCurationService } from './curationService.js';
import { AiProviderError } from './provider.js';
import type { WordCategory } from './schemas.js';

export function registerAiAdminRoutes(
  app: FastifyInstance,
  deps: {
    config: AiConfig;
    curationService: AiCurationService;
    adminDataService: AdminCurationDataService;
    graph: WordGraph;
    sessionStore?: AdminSessionStore;
  }
) {
  const { config, curationService, adminDataService, graph } = deps;
  const sessionStore = deps.sessionStore ?? new AdminSessionStore();

  // --- AUTENTICAÇÃO ADMINISTRATIVA ---
  app.post<{ Body: { adminKey?: string } }>(
    '/api/v1/admin/auth/login',
    async (request, reply) => {
      if (!config.adminApiKey) {
        return reply.status(503).send({
          code: 'ADMIN_DISABLED',
          message: 'Autenticação administrativa desabilitada (ADMIN_API_KEY não configurada).',
        });
      }

      const key = request.body?.adminKey ?? '';
      if (!verifyAdminKey(key, config.adminApiKey)) {
        return reply.status(401).send({
          code: 'INVALID_CREDENTIALS',
          message: 'Chave administrativa inválida.',
        });
      }

      const { token, expiresAt } = sessionStore.createSession();
      const maxAgeSec = Math.floor((expiresAt - Date.now()) / 1000);
      const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';

      reply.header(
        'Set-Cookie',
        `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`
      );

      return {
        authenticated: true,
        expiresAt: new Date(expiresAt).toISOString(),
      };
    }
  );

  app.post('/api/v1/admin/auth/logout', async (request, reply) => {
    const cookieHeader = request.headers.cookie ?? '';
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE_NAME}=([^;]+)`));
    if (match) {
      sessionStore.revokeSession(decodeURIComponent(match[1]));
    }
    reply.header(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
    );
    return { authenticated: false };
  });

  app.get('/api/v1/admin/auth/session', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    return { authenticated: true };
  });

  // --- DASHBOARD ---
  app.get('/api/v1/admin/dashboard', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    try {
      return await adminDataService.getDashboardStats();
    } catch (err) {
      return reply.status(503).send({
        code: 'DATABASE_UNAVAILABLE',
        message: err instanceof Error ? err.message : 'Banco indisponível.',
      });
    }
  });

  // --- GESTÃO DE CURADORIA DE PALAVRAS ---
  app.post<{
    Body: {
      words?: string[];
      count?: number;
      wordLength?: number;
      forceReprocess?: boolean;
    };
  }>('/api/v1/admin/ai/curate-words', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;

    const { words, count, wordLength, forceReprocess } = request.body ?? {};
    let targetWords = Array.isArray(words) ? words : [];

    if (targetWords.length === 0 && typeof count === 'number' && count > 0) {
      if (count > 50) {
        return reply.status(400).send({
          code: 'BATCH_LIMIT_EXCEEDED',
          message: 'Máximo de 50 palavras por requisição administrativa.',
        });
      }
      targetWords = await adminDataService.pickUncuratedApprovedWords({
        count,
        wordLength,
      });
      if (targetWords.length === 0) {
        return {
          requested: 0,
          fromCacheOrDb: 0,
          processedByAi: 0,
          failedBatches: 0,
          errors: [],
          items: [],
          totalPromptTokens: 0,
          totalOutputTokens: 0,
        };
      }
    }

    if (targetWords.length === 0) {
      return reply.status(400).send({
        code: 'INVALID_PAYLOAD',
        message: 'Informe uma lista em `words` ou `count` entre 1 e 50.',
      });
    }
    if (targetWords.length > 50) {
      return reply.status(400).send({
        code: 'BATCH_LIMIT_EXCEEDED',
        message: 'Máximo de 50 palavras por requisição administrativa.',
      });
    }

    const result = await curationService.curateWords(targetWords, {
      forceReprocess: Boolean(forceReprocess),
    });

    try {
      await adminDataService.recordBatchAudit({
        requested: result.requested,
        processedByAi: result.processedByAi,
        fromCacheOrDb: result.fromCacheOrDb,
        failedBatches: result.failedBatches,
      });
    } catch {
      // Não falhar se DB não estiver conectado em testes unitários
    }

    return result;
  });

  app.get<{
    Querystring: {
      page?: string;
      pageSize?: string;
      search?: string;
      category?: string;
      familiarity?: string;
      reviewStatus?: string;
      uncertain?: string;
      sortBy?: 'analyzedAt' | 'familiarity';
      sortDir?: 'asc' | 'desc';
    };
  }>('/api/v1/admin/ai/curations', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    const q = request.query ?? {};
    return adminDataService.listCurations({
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 15,
      search: q.search,
      category: q.category || undefined,
      familiarity: q.familiarity ? Number(q.familiarity) : undefined,
      reviewStatus: q.reviewStatus || undefined,
      uncertain: q.uncertain === 'true' ? true : q.uncertain === 'false' ? false : undefined,
      sortBy: q.sortBy,
      sortDir: q.sortDir,
    });
  });

  app.get<{
    Querystring: { page?: string; pageSize?: string };
  }>('/api/v1/admin/ai/curations/pending', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    const q = request.query ?? {};
    return adminDataService.listCurations({
      reviewStatus: 'pending_review',
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 15,
    });
  });

  app.patch<{
    Params: { id: string };
    Body: {
      definition?: string | null;
      meaningPtBr?: string | null;
      category?: WordCategory;
      familiarity?: number | null;
      notes?: string | null;
      uncertain?: boolean;
      reviewStatus?: 'pending_review' | 'approved' | 'rejected';
    };
  }>('/api/v1/admin/ai/curations/:id', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    const id = Number(request.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.status(400).send({ code: 'INVALID_ID', message: 'ID inválido.' });
    }

    try {
      const updated = await adminDataService.updateCuration(id, request.body ?? {});
      if (!updated) {
        return reply.status(404).send({ code: 'NOT_FOUND', message: 'Curadoria não encontrada.' });
      }
      return { item: updated };
    } catch (err) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Dados inválidos.',
      });
    }
  });

  // --- AVALIAÇÃO DE DESAFIOS ---
  app.post<{
    Body: {
      difficulty?: string;
      startWord?: string;
      targetWord?: string;
      forceReprocess?: boolean;
    };
  }>('/api/v1/admin/ai/evaluate-challenge', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;

    const { difficulty = '', startWord = '', targetWord = '', forceReprocess } = request.body ?? {};
    const bfs = findShortestPath(graph, startWord, targetWord);
    if (!bfs.found || bfs.distance <= 0) {
      return reply.status(422).send({
        code: 'INVALID_CHALLENGE_PAIR',
        message: 'O desafio não possui caminho válido no motor determinístico (BFS).',
      });
    }

    try {
      return await curationService.evaluateChallenge(
        {
          difficulty,
          startWord,
          targetWord,
          optimalDistance: bfs.distance,
        },
        { forceReprocess: Boolean(forceReprocess) }
      );
    } catch (err) {
      if (err instanceof AiProviderError) {
        const status = err.code === 'AI_NOT_CONFIGURED' ? 503 : 502;
        return reply.status(status).send({
          code: err.code,
          message: err.message,
        });
      }
      throw err;
    }
  });

  app.get<{
    Querystring: {
      page?: string;
      pageSize?: string;
      search?: string;
      recommendation?: string;
      difficulty?: string;
      obscurityRisk?: string;
      frustrationRisk?: string;
    };
  }>('/api/v1/admin/ai/challenge-evaluations', async (request, reply) => {
    if (!authorizeAdminRequest(request, reply, config, sessionStore)) return;
    const q = request.query ?? {};
    return adminDataService.listChallengeEvaluations({
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 15,
      search: q.search,
      recommendation: q.recommendation || undefined,
      difficulty: q.difficulty || undefined,
      obscurityRisk: q.obscurityRisk || undefined,
      frustrationRisk: q.frustrationRisk || undefined,
    });
  });
}
