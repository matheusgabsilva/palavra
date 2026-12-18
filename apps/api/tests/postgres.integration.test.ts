import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { WordGraph } from '@chegar/game-engine';
import { PrismaGameStore } from '../src/modules/game/prismaGameStore.js';
import { loadAiConfig } from '../src/modules/ai/config.js';
import { GeminiAiProvider } from '../src/modules/ai/provider.js';
import { AiCurationService } from '../src/modules/ai/curationService.js';
import { AdminCurationDataService } from '../src/modules/ai/adminService.js';

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);

describe('PostgreSQL Real — PrismaGameStore e Integridade', () => {
  it(
    'deve executar o ciclo completo contra PostgreSQL real e sobreviver à reinicialização da instância',
    { skip: !hasDatabaseUrl },
    async () => {
      const prisma1 = new PrismaClient();
      await prisma1.$connect();

      const graph = new WordGraph([
        { canonical: 'LADO', status: 'approved' },
        { canonical: 'LIDO', status: 'approved' },
        { canonical: 'LIGO', status: 'approved' },
        { canonical: 'FIGO', status: 'approved' },
      ]);

      const store1 = new PrismaGameStore(prisma1);
      let createdGameId: string | null = null;
      let challengeIdToDelete: number | null = null;

      try {
        // 1. Criar uma partida
        const created = await store1.create({
          difficulty: 'facil',
          startWord: 'LADO',
          targetWord: 'FIGO',
          optimalDistance: 3,
        });
        createdGameId = created.id;
        assert.equal(created.status, 'active');
        assert.equal(created.optimalDistance, null); // Não exposto antes do encerramento

        // 2. Recuperar a partida pelo ID
        const fetched = await store1.get(created.id);
        assert.ok(fetched);
        assert.deepEqual(fetched.ladder, ['LADO']);
        assert.equal(fetched.optimalDistance, null);

        // 3 e 4. Registrar uma jogada e consultar histórico
        const move1 = await store1.move(created.id, 'LIDO', graph);
        assert.equal(move1?.accepted, true);
        assert.deepEqual(move1?.game.ladder, ['LADO', 'LIDO']);
        assert.equal(move1?.game.jumpsUsed, 1);

        // 5. Desfazer a jogada
        const undone = await store1.undo(created.id);
        assert.deepEqual(undone?.ladder, ['LADO']);
        assert.equal(undone?.jumpsUsed, 0);

        // 6. Registrar jogada e Reiniciar
        await store1.move(created.id, 'LIDO', graph);
        const restarted = await store1.restart(created.id);
        assert.deepEqual(restarted?.ladder, ['LADO']);
        assert.equal(restarted?.jumpsUsed, 0);

        // 7. Registrar novas jogadas (LIDO -> LIGO) e simular reinicialização da API
        await store1.move(created.id, 'LIDO', graph);
        await store1.move(created.id, 'LIGO', graph);
        await prisma1.$disconnect();

        // 10 e 11. Nova instância PrismaClient (como após restart do servidor)
        const prisma2 = new PrismaClient();
        await prisma2.$connect();
        const store2 = new PrismaGameStore(prisma2);

        const recovered = await store2.get(created.id);
        assert.ok(recovered);
        assert.deepEqual(recovered.ladder, ['LADO', 'LIDO', 'LIGO']);
        assert.equal(recovered.jumpsUsed, 2);
        assert.equal(recovered.optimalDistance, null);

        // 8 e 9. Finalizar partida com vitória e conferir estrelas + optimalDistance
        const win = await store2.move(created.id, 'FIGO', graph);
        assert.equal(win?.accepted, true);
        assert.equal(win?.game.status, 'won');
        assert.equal(win?.game.stars, 3);
        assert.equal(win?.game.optimalDistance, 3);

        // Verifica integridade no banco
        const dbRecord = await prisma2.game.findUnique({
          where: { id: created.id },
          include: { moves: true, challenge: true },
        });
        assert.ok(dbRecord);
        challengeIdToDelete = dbRecord.challengeId;
        assert.equal(dbRecord.moves.length, 4);

        // Limpeza dos registros de teste
        await prisma2.game.delete({ where: { id: created.id } });
        if (challengeIdToDelete !== null) {
          await prisma2.challenge.delete({ where: { id: challengeIdToDelete } });
        }
        await prisma2.$disconnect();
      } catch (err) {
        await prisma1.$disconnect().catch(() => {});
        throw err;
      }
    }
  );

  it(
    'deve persistir WordCuration e ChallengeEvaluation de forma idempotente no PostgreSQL real',
    { skip: !hasDatabaseUrl },
    async () => {
      const prisma = new PrismaClient();
      await prisma.$connect();

      const config = loadAiConfig({ GEMINI_API_KEY: 'test', GEMINI_MODEL: 'gemini-2.5-flash' });
      const provider = new GeminiAiProvider(
        config,
        {
          async generateJson({ prompt }) {
            if (prompt.includes('Palavras:')) {
              return {
                text: JSON.stringify([
                  {
                    word: 'LADO',
                    definition: 'Face ou parte lateral',
                    meaningPtBr: 'Cada uma das partes laterais de algo.',
                    familiarity: 5,
                    category: 'common',
                    rationale: 'Muito comum',
                    uncertain: false,
                  },
                ]),
                usage: { promptTokens: 20, outputTokens: 20 },
              };
            }
            return {
              text: JSON.stringify({
                familiarityScore: 5,
                obscurityRisk: 'low',
                frustrationRisk: 'low',
                recommendation: 'approve',
                rationale: 'Par acessível',
              }),
              usage: { promptTokens: 15, outputTokens: 15 },
            };
          },
        },
        1
      );

      const service = new AiCurationService(provider, config, prisma);

      try {
        const cur1 = await service.curateWords(['LADO'], { forceReprocess: true });
        assert.equal(cur1.processedByAi, 1);

        // Segunda chamada deve ler do cache/DB sem reprocessar
        const service2 = new AiCurationService(provider, config, prisma);
        const cur2 = await service2.curateWords(['LADO']);
        assert.equal(cur2.fromCacheOrDb, 1);
        assert.equal(cur2.processedByAi, 0);

        const eval1 = await service.evaluateChallenge(
          { difficulty: 'facil', startWord: 'LADO', targetWord: 'FIGO', optimalDistance: 3 },
          { forceReprocess: true }
        );
        assert.equal(eval1.evaluation.recommendation, 'approve');

        // Limpeza dos metadados de teste
        const wordRow = await prisma.word.findUnique({ where: { canonical: 'LADO' } });
        if (wordRow) {
          await prisma.wordCuration.deleteMany({ where: { wordId: wordRow.id } });
        }
        await prisma.challengeEvaluation.deleteMany({
          where: { difficulty: 'facil', startWord: 'LADO', targetWord: 'FIGO' },
        });
      } finally {
        await prisma.$disconnect();
      }
    }
  );

  it(
    'deve executar dashboard, paginação, filtros, aprovação, edição e auditoria administrativa no PostgreSQL real sem alterar Word.status',
    { skip: !hasDatabaseUrl },
    async () => {
      const prisma = new PrismaClient();
      await prisma.$connect();

      const adminService = new AdminCurationDataService(prisma);

      try {
        // Verifica palavras já persistidas na Fase 5.1 (ex: SINO)
        const list = await adminService.listCurations({
          search: 'SINO',
          page: 1,
          pageSize: 10,
        });
        assert.ok(list.total >= 1);
        const sinoCuration = list.items[0];
        const originalWordStatus = sinoCuration.word.status;
        const originalReviewStatus = sinoCuration.reviewStatus;

        // Aprovar + editar observação
        const approved = await adminService.updateCuration(sinoCuration.id, {
          reviewStatus: 'approved',
          notes: 'Validado em teste Fase 6',
        });
        assert.ok(approved);
        assert.equal(approved.reviewStatus, 'approved');
        assert.equal(approved.word.status, originalWordStatus); // Nunca altera Word.status

        // Dashboard real
        const dash = await adminService.getDashboardStats();
        assert.ok(dash.words.totalAnalyzed >= 5);
        assert.ok(dash.recentActivities.length >= 1);

        // Restaura status original e limpa log de auditoria do teste
        await adminService.updateCuration(sinoCuration.id, {
          reviewStatus: originalReviewStatus as 'pending_review' | 'approved' | 'rejected',
          notes: null,
        });
        await prisma.adminAuditLog.deleteMany({
          where: { targetId: String(sinoCuration.id) },
        });
      } finally {
        await prisma.$disconnect();
      }
    }
  );
});
