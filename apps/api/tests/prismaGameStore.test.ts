import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WordGraph } from '@chegar/game-engine';
import { PrismaGameStore } from '../src/modules/game/prismaGameStore.js';

describe('PrismaGameStore — Contrato de Persistência e Transações', () => {
  it('deve criar, recuperar, registrar jogada, desfazer, reiniciar e desistir via Prisma', async () => {
    const graph = new WordGraph([
      { canonical: 'SINO', status: 'approved' },
      { canonical: 'SONO', status: 'approved' },
      { canonical: 'FOME', status: 'approved' },
    ]);

    let challengeIdSeq = 1;
    const storedGames = new Map<
      string,
      {
        id: string;
        challengeId: number;
        status: string;
        jumpsUsed: number;
        stars: number | null;
        challenge: {
          id: number;
          difficulty: string;
          startWord: string;
          targetWord: string;
          optimalDistance: number;
          maxJumps: number;
        };
        moves: Array<{ stepOrder: number; word: string }>;
      }
    >();

    const txMock = {
      challenge: {
        create: async ({ data }: { data: { difficulty: string; startWord: string; targetWord: string; optimalDistance: number; maxJumps: number } }) => ({
          id: challengeIdSeq++,
          ...data,
        }),
      },
      game: {
        create: async ({ data }: { data: { challengeId: number; status: string; jumpsUsed: number; stars: number | null; moves: { create: { stepOrder: number; word: string } } } }) => {
          const id = 'game-uuid-1';
          const record = {
            id,
            challengeId: data.challengeId,
            status: data.status,
            jumpsUsed: data.jumpsUsed,
            stars: data.stars,
            challenge: {
              id: data.challengeId,
              difficulty: 'facil',
              startWord: 'SINO',
              targetWord: 'FOME',
              optimalDistance: 5,
              maxJumps: 7,
            },
            moves: [data.moves.create],
          };
          storedGames.set(id, record);
          return record;
        },
        findUnique: async ({ where }: { where: { id: string } }) => storedGames.get(where.id) ?? null,
        update: async ({ where, data }: { where: { id: string }; data: { jumpsUsed?: number; status?: string; stars?: number | null; moves?: { create: { stepOrder: number; word: string } } } }) => {
          const g = storedGames.get(where.id)!;
          if (data.jumpsUsed !== undefined) g.jumpsUsed = data.jumpsUsed;
          if (data.status !== undefined) g.status = data.status;
          if (data.stars !== undefined) g.stars = data.stars;
          if (data.moves?.create) g.moves.push(data.moves.create);
          return g;
        },
      },
      gameMove: {
        delete: async ({ where }: { where: { gameId_stepOrder: { gameId: string; stepOrder: number } } }) => {
          const g = storedGames.get(where.gameId_stepOrder.gameId)!;
          g.moves = g.moves.filter((m) => m.stepOrder !== where.gameId_stepOrder.stepOrder);
        },
        deleteMany: async ({ where }: { where: { gameId: string; stepOrder: { gt: number } } }) => {
          const g = storedGames.get(where.gameId)!;
          g.moves = g.moves.filter((m) => m.stepOrder <= where.stepOrder.gt);
        },
      },
    };

    const prismaMock = {
      $transaction: async <T>(fn: (tx: typeof txMock) => Promise<T>) => fn(txMock),
      game: txMock.game,
    };

    const store = new PrismaGameStore(prismaMock as never);
    const created = await store.create({
      difficulty: 'facil',
      startWord: 'SINO',
      targetWord: 'FOME',
      optimalDistance: 5,
    });
    assert.equal(created.id, 'game-uuid-1');
    assert.equal(created.optimalDistance, null);

    const moved = await store.move(created.id, 'SONO', graph);
    assert.equal(moved?.accepted, true);
    assert.deepEqual(moved?.game.ladder, ['SINO', 'SONO']);

    const undone = await store.undo(created.id);
    assert.deepEqual(undone?.ladder, ['SINO']);

    await store.move(created.id, 'SONO', graph);
    const restarted = await store.restart(created.id);
    assert.deepEqual(restarted?.ladder, ['SINO']);

    const abandoned = await store.abandon(created.id);
    assert.equal(abandoned?.status, 'abandoned');
  });
});
