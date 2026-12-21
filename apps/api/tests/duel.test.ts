import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ChallengeGenerator, WordGraph, findShortestPath } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { DuelSseHub } from '../src/modules/duel/duelSseHub.js';
import { PrismaDuelStore } from '../src/modules/duel/duelStore.js';
import type { PublicDuelMatch } from '../src/modules/duel/duelTypes.js';

function loadDatabaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.resolve(process.cwd(), '..', '..', '.env');
  if (!fs.existsSync(envPath)) return null;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('DATABASE_URL=')) {
      return line.slice('DATABASE_URL='.length).trim();
    }
  }
  return null;
}

function createTestGraph(): WordGraph {
  return new WordGraph([
    { canonical: 'CASA', status: 'approved' },
    { canonical: 'CAMA', status: 'approved' },
    { canonical: 'LAMA', status: 'approved' },
    { canonical: 'LATA', status: 'approved' },
    { canonical: 'PATA', status: 'approved' },
    { canonical: 'PATO', status: 'approved' },
    { canonical: 'MATO', status: 'approved' },
    { canonical: 'MOTO', status: 'approved' },
    { canonical: 'ROTO', status: 'approved' },
  ]);
}

async function apiJson<T>(
  baseUrl: string,
  urlPath: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('Duelo por Pontuação — PostgreSQL Real, SSE e Concorrência (Fase 21)', () => {
  it('deve executar duelo simultâneo, privacidade de caminho, penalidade apenas em erros, transição automática, meta atingida, revanche e estatísticas', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$connect();

    const graph = createTestGraph();
    const duelSseHub = new DuelSseHub(150); // 150ms entre rodadas para teste ágil
    const app = await buildApp({ graph, prisma, duelSseHub });
    const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });

    const createdRoomCodes: string[] = [];
    const createdPlayerIds: string[] = [];

    try {
      const p1 = await apiJson<{ player: { id: string }; token: string }>(
        baseUrl,
        '/api/v1/players/register',
        { method: 'POST', body: { nickname: 'Duel_P1', avatarId: 'owl' } }
      );
      const p2 = await apiJson<{ player: { id: string }; token: string }>(
        baseUrl,
        '/api/v1/players/register',
        { method: 'POST', body: { nickname: 'Duel_P2', avatarId: 'fox' } }
      );
      assert.equal(p1.status, 201);
      assert.equal(p2.status, 201);
      createdPlayerIds.push(p1.data.player.id, p2.data.player.id);

      // Cria sala com modalidade Rápida (1.000 pts)
      const roomRes = await apiJson<{ room: { code: string; duelTargetScore: number } }>(
        baseUrl,
        '/api/v1/rooms',
        {
          method: 'POST',
          token: p1.data.token,
          body: { visibility: 'private', difficulty: 'facil', duelMode: 'quick', maxPlayers: 2 },
        }
      );
      assert.equal(roomRes.status, 201);
      assert.equal(roomRes.data.room.duelTargetScore, 1000);
      const roomCode = roomRes.data.room.code;
      createdRoomCodes.push(roomCode);

      await apiJson(baseUrl, '/api/v1/rooms/join', {
        method: 'POST',
        token: p2.data.token,
        body: { code: roomCode },
      });

      const startRes = await apiJson<{ duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/rooms/${roomCode}/duel/start`,
        { method: 'POST', token: p1.data.token }
      );
      assert.equal(startRes.status, 201);
      const duel = startRes.data.duel;
      assert.equal(duel.targetScore, 1000);
      assert.equal(duel.currentRoundNumber, 1);
      assert.ok(duel.currentRound);

      // Ambos recebem exatamente o mesmo desafio
      const p2Duel = await apiJson<{ duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/duels/${duel.id}`,
        { token: p2.data.token }
      );
      assert.equal(p2Duel.data.duel.currentRound?.startWord, duel.currentRound.startWord);
      assert.equal(p2Duel.data.duel.currentRound?.targetWord, duel.currentRound.targetWord);

      const bfs = findShortestPath(
        graph,
        duel.currentRound.startWord,
        duel.currentRound.targetWord,
        { maxDepth: 10 }
      );
      const steps = bfs.path.slice(1);

      // P1 comete 1 erro lexical -> attemptNumber de P1 sobe para 2, mas P2 continua em 1
      const badRes = await apiJson<{ code: string; duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/duels/${duel.id}/moves`,
        { method: 'POST', token: p1.data.token, body: { word: 'ZZZZ' } }
      );
      assert.equal(badRes.status, 422);
      assert.equal(badRes.data.duel.currentRound?.myState.attemptNumber, 2);

      // P1 faz jogadas válidas até resolver (sem incrementar attemptNumber pelas válidas)
      let p1AfterMove: PublicDuelMatch = badRes.data.duel;
      for (const w of steps) {
        const moveRes = await apiJson<{ outcome: string; earnedPoints: number; duel: PublicDuelMatch }>(
          baseUrl,
          `/api/v1/duels/${duel.id}/moves`,
          { method: 'POST', token: p1.data.token, body: { word: w } }
        );
        assert.equal(moveRes.status, 200);
        p1AfterMove = moveRes.data.duel;
      }
      assert.equal(p1AfterMove.currentRound?.myState.status, 'solved');
      assert.equal(p1AfterMove.currentRound?.myState.attemptNumber, 2);
      assert.ok(p1AfterMove.currentRound!.myState.earnedPoints >= 90);
      // Privacidade: enquanto P2 não terminou, P2 vê P1 como solved mas ladder de P1 é null!
      const p2ViewMid = await apiJson<{ duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/duels/${duel.id}`,
        { token: p2.data.token }
      );
      assert.equal(p2ViewMid.data.duel.currentRound?.opponents[0].status, 'solved');
      assert.equal(p2ViewMid.data.duel.currentRound?.opponents[0].ladder, null);

      // Tentativa duplicada de jogar após resolver -> 409 PLAYER_ROUND_ALREADY_FINISHED
      const dupMove = await apiJson<{ code: string }>(
        baseUrl,
        `/api/v1/duels/${duel.id}/moves`,
        { method: 'POST', token: p1.data.token, body: { word: steps[0] } }
      );
      assert.equal(dupMove.status, 409);

      // P2 resolve a Rodada 1 -> rodada fecha e Rodada 2 abre automaticamente após 150ms!
      for (const w of steps) {
        await apiJson(baseUrl, `/api/v1/duels/${duel.id}/moves`, {
          method: 'POST',
          token: p2.data.token,
          body: { word: w },
        });
      }

      // Aguarda transição automática para Rodada 2 (sem clicar em nada!)
      await new Promise((r) => setTimeout(r, 350));
      const round2Res = await apiJson<{ duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/duels/${duel.id}`,
        { token: p1.data.token }
      );
      assert.equal(round2Res.data.duel.currentRoundNumber, 2);
      assert.equal(round2Res.data.duel.currentRound?.status, 'active');
      assert.equal(round2Res.data.duel.roundHistory.length, 1);
      // No histórico da rodada concluída, ambos os caminhos estão revelados
      assert.ok(round2Res.data.duel.roundHistory[0].results.every((r) => r.ladder.length >= 2));

      // Joga rodadas até P1 atingir a meta de 1.000 pontos (ou ajusta pontuação próxima da meta para testar o cruzamento exato)
      await prisma.duelPlayerScore.update({
        where: {
          duelId_playerId: { duelId: duel.id, playerId: p1.data.player.id },
        },
        data: { totalScore: 950 },
      });

      const r2 = round2Res.data.duel.currentRound!;
      const bfs2 = findShortestPath(graph, r2.startWord, r2.targetWord, { maxDepth: 10 });
      const steps2 = bfs2.path.slice(1);
      let finalDuel: PublicDuelMatch | null = null;
      for (const w of steps2) {
        const res = await apiJson<{ duel: PublicDuelMatch }>(
          baseUrl,
          `/api/v1/duels/${duel.id}/moves`,
          { method: 'POST', token: p1.data.token, body: { word: w } }
        );
        finalDuel = res.data.duel;
      }

      assert.equal(finalDuel?.status, 'finished');
      assert.equal(finalDuel?.winnerPlayerId, p1.data.player.id);
      assert.ok((finalDuel?.scores.find((s) => s.playerId === p1.data.player.id)?.totalScore ?? 0) >= 1000);

      // Estatísticas persistidas para P1
      const statsRes = await apiJson<{
        stats: { matchesPlayed: number; matchesWon: number; totalScore: number };
      }>(baseUrl, '/api/v1/players/me/duel-stats', { token: p1.data.token });
      assert.equal(statsRes.status, 200);
      assert.equal(statsRes.data.stats.matchesPlayed, 1);
      assert.equal(statsRes.data.stats.matchesWon, 1);
      assert.ok(statsRes.data.stats.totalScore >= 1000);

      // Revanche na mesma sala!
      const rematchRes = await apiJson<{ duel: PublicDuelMatch }>(
        baseUrl,
        `/api/v1/rooms/${roomCode}/duel/start`,
        { method: 'POST', token: p1.data.token }
      );
      assert.equal(rematchRes.status, 201);
      assert.notEqual(rematchRes.data.duel.id, duel.id);
      assert.equal(rematchRes.data.duel.currentRoundNumber, 1);
      assert.equal(rematchRes.data.duel.scores.every((s) => s.totalScore === 0), true);
    } finally {
      await app.close();
      await prisma.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma.$disconnect();
    }
  });

  it('deve tratar expiração de 60s, recuperação de timer após restart e concorrência sem dois vencedores', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma1 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma1.$connect();
    const graph = createTestGraph();
    const generator = new ChallengeGenerator(graph);
    const duelStore1 = new PrismaDuelStore(prisma1);

    const app = await buildApp({ graph, prisma: prisma1 });
    const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });

    const createdRoomCodes: string[] = [];
    const createdPlayerIds: string[] = [];

    try {
      const p1 = await apiJson<{ player: { id: string }; token: string }>(
        baseUrl,
        '/api/v1/players/register',
        { method: 'POST', body: { nickname: 'DuelRec_1', avatarId: 'cat' } }
      );
      const p2 = await apiJson<{ player: { id: string }; token: string }>(
        baseUrl,
        '/api/v1/players/register',
        { method: 'POST', body: { nickname: 'DuelRec_2', avatarId: 'dog' } }
      );
      createdPlayerIds.push(p1.data.player.id, p2.data.player.id);

      const roomRes = await apiJson<{ room: { code: string } }>(baseUrl, '/api/v1/rooms', {
        method: 'POST',
        token: p1.data.token,
        body: { visibility: 'private', difficulty: 'facil', duelMode: 'quick', maxPlayers: 2 },
      });
      const roomCode = roomRes.data.room.code;
      createdRoomCodes.push(roomCode);

      await apiJson(baseUrl, '/api/v1/rooms/join', {
        method: 'POST',
        token: p2.data.token,
        body: { code: roomCode },
      });

      const duel = await duelStore1.startDuel({
        roomCode,
        hostPlayerId: p1.data.player.id,
        generator,
        graph,
      });

      // Ajusta ambos a 950 pts e força expiração iminente no banco para testar recoverActiveTimers + concorrência
      await prisma1.duelPlayerScore.updateMany({
        where: { duelId: duel.id },
        data: { totalScore: 950 },
      });

      const r = duel.currentRound!;
      const bfs = findShortestPath(graph, r.startWord, r.targetWord, { maxDepth: 10 });
      const steps = bfs.path.slice(1);
      // Ambos jogam até o penúltimo passo simultaneamente
      for (let i = 0; i < steps.length - 1; i++) {
        await Promise.all([
          duelStore1.submitDuelMove({ duelId: duel.id, playerId: p1.data.player.id, word: steps[i], graph }),
          duelStore1.submitDuelMove({ duelId: duel.id, playerId: p2.data.player.id, word: steps[i], graph }),
        ]);
      }

      // Ambos tentam dar o golpe final vencedor exatamente ao mesmo tempo!
      const lastWord = steps[steps.length - 1];
      const [winA, winB] = await Promise.allSettled([
        duelStore1.submitDuelMove({ duelId: duel.id, playerId: p1.data.player.id, word: lastWord, graph }),
        duelStore1.submitDuelMove({ duelId: duel.id, playerId: p2.data.player.id, word: lastWord, graph }),
      ]);
      const fulfilled = [winA, winB].filter((x) => x.status === 'fulfilled');
      const rejected = [winA, winB].filter((x) => x.status === 'rejected');
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);

      const finalState = await duelStore1.getDuelForPlayer(duel.id, p1.data.player.id);
      assert.equal(finalState?.status, 'finished');
      assert.ok(finalState?.winnerPlayerId);

      // Testa recuperação de timer expirado após restart
      const duel2 = await duelStore1.startDuel({
        roomCode,
        hostPlayerId: p1.data.player.id,
        generator,
        graph,
      });
      await prisma1.duelRound.update({
        where: { id: duel2.currentRound!.id },
        data: { endsAt: new Date(Date.now() + 80) },
      });

      const sseHub2 = new DuelSseHub(100);
      const recovered = await sseHub2.recoverActiveTimers({
        store: duelStore1,
        generator,
        graph,
      });
      assert.ok(recovered >= 1);

      await new Promise((res) => setTimeout(res, 320));
      const afterExpiry = await duelStore1.getDuelForPlayer(duel2.id, p1.data.player.id);
      assert.equal(afterExpiry?.currentRoundNumber, 2);
      assert.equal(afterExpiry?.roundHistory.length, 1);
      assert.equal(
        afterExpiry?.roundHistory[0].results.every((x) => x.earnedPoints === 0),
        true
      );
      sseHub2.closeAll();
    } finally {
      await app.close();
      await prisma1.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma1.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma1.$disconnect();
    }
  });
});
