import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ChallengeGenerator, WordGraph, findShortestPath } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { PrismaPlayerStore } from '../src/modules/players/playerStore.js';
import { PrismaRoomStore } from '../src/modules/rooms/roomStore.js';
import { PrismaMultiplayerStore } from '../src/modules/multiplayer/multiplayerStore.js';
import { MultiplayerSseHub } from '../src/modules/multiplayer/multiplayerSseHub.js';
import type { PublicMultiplayerGame } from '../src/modules/multiplayer/multiplayerTypes.js';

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

async function playRoundViaHttp(params: {
  baseUrl: string;
  graph: WordGraph;
  game: PublicMultiplayerGame;
  tokensByPlayerId: Map<string, string>;
}): Promise<PublicMultiplayerGame> {
  let current = params.game;
  const bfs = findShortestPath(params.graph, current.startWord, current.targetWord, {
    maxDepth: 10,
  });
  assert.equal(bfs.found, true);
  const steps = bfs.path.slice(1);

  for (const word of steps) {
    if (current.status !== 'active') break;
    const token = params.tokensByPlayerId.get(current.currentTurnPlayerId)!;
    const res = await apiJson<{ accepted: boolean; game: PublicMultiplayerGame }>(
      params.baseUrl,
      `/api/v1/games/${current.id}/moves`,
      {
        method: 'POST',
        token,
        body: { word, turnVersion: current.turnVersion },
      }
    );
    assert.equal(res.status, 200);
    current = res.data.game;
  }

  assert.equal(current.status, 'finished');
  return current;
}

describe('Fase 19 — Homologação Aprofundada de Séries Multiplayer', () => {
  it('deve homologar ciclos completos de Best of 3, Best of 5 (com empate) e Best of 7 (8 jogadores), concorrência e isolamento entre salas', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$connect();

    const graph = createTestGraph();
    const app = await buildApp({
      graph,
      prisma,
    });
    const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });

    const createdRoomCodes: string[] = [];
    const createdPlayerIds: string[] = [];

    try {
      // Registra 8 jogadores via HTTP
      const tokensByPlayerId = new Map<string, string>();
      const players: Array<{ id: string; token: string }> = [];
      for (let i = 1; i <= 8; i++) {
        const reg = await apiJson<{ player: { id: string }; token: string }>(
          baseUrl,
          '/api/v1/players/register',
          {
            method: 'POST',
            body: { nickname: `Homol_P${i}`, avatarId: 'fox' },
          }
        );
        assert.equal(reg.status, 201);
        players.push({ id: reg.data.player.id, token: reg.data.token });
        tokensByPlayerId.set(reg.data.player.id, reg.data.token);
        createdPlayerIds.push(reg.data.player.id);
      }

      // === 1. BEST OF 3 (2 jogadores) + concorrência de vitória e nova série ===
      const createMd3 = await apiJson<{ room: { code: string; targetWins: number } }>(
        baseUrl,
        '/api/v1/rooms',
        {
          method: 'POST',
          token: players[0].token,
          body: { visibility: 'private', difficulty: 'facil', seriesFormat: 'best_of_3', maxPlayers: 2 },
        }
      );
      assert.equal(createMd3.status, 201);
      assert.equal(createMd3.data.room.targetWins, 2);
      const codeMd3 = createMd3.data.room.code;
      createdRoomCodes.push(codeMd3);

      await apiJson(baseUrl, '/api/v1/rooms/join', {
        method: 'POST',
        token: players[1].token,
        body: { code: codeMd3 },
      });

      const startMd3 = await apiJson<{ game: PublicMultiplayerGame }>(
        baseUrl,
        `/api/v1/rooms/${codeMd3}/start`,
        { method: 'POST', token: players[0].token }
      );
      assert.equal(startMd3.status, 201);
      let gMd3 = startMd3.data.game;

      // Tentativa de iniciar nova série enquanto outra está ativa -> 409 SERIES_IN_PROGRESS
      const dupSeries = await apiJson<{ code: string }>(
        baseUrl,
        `/api/v1/rooms/${codeMd3}/series/new`,
        { method: 'POST', token: players[0].token, body: {} }
      );
      assert.equal(dupSeries.status, 409);
      assert.equal(dupSeries.data.code, 'SERIES_IN_PROGRESS');

      // Joga até penúltimo passo e dispara 2 requisições simultâneas no passo vencedor
      const bfsMd3 = findShortestPath(graph, gMd3.startWord, gMd3.targetWord, { maxDepth: 10 });
      const stepsMd3 = bfsMd3.path.slice(1);
      for (let i = 0; i < stepsMd3.length - 1; i++) {
        const tok = tokensByPlayerId.get(gMd3.currentTurnPlayerId)!;
        const m = await apiJson<{ game: PublicMultiplayerGame }>(
          baseUrl,
          `/api/v1/games/${gMd3.id}/moves`,
          { method: 'POST', token: tok, body: { word: stepsMd3[i], turnVersion: gMd3.turnVersion } }
        );
        gMd3 = m.data.game;
      }

      const winTok = tokensByPlayerId.get(gMd3.currentTurnPlayerId)!;
      const winWord = stepsMd3[stepsMd3.length - 1];
      const [winRace1, winRace2] = await Promise.all([
        apiJson<{ game: PublicMultiplayerGame }>(baseUrl, `/api/v1/games/${gMd3.id}/moves`, {
          method: 'POST',
          token: winTok,
          body: { word: winWord, turnVersion: gMd3.turnVersion },
        }),
        apiJson<{ game: PublicMultiplayerGame }>(baseUrl, `/api/v1/games/${gMd3.id}/moves`, {
          method: 'POST',
          token: winTok,
          body: { word: winWord, turnVersion: gMd3.turnVersion },
        }),
      ]);
      const raceStatuses = [winRace1.status, winRace2.status].sort();
      assert.deepEqual(raceStatuses, [200, 409]);

      // Joga demais rodadas até definir campeão MD3 (2 vitórias)
      let currentMd3 = winRace1.status === 200 ? winRace1.data.game : winRace2.data.game;
      while (currentMd3.series?.status !== 'finished') {
        const nextRes = await apiJson<{ game: PublicMultiplayerGame }>(
          baseUrl,
          `/api/v1/rooms/${codeMd3}/rounds/next`,
          { method: 'POST', token: players[0].token }
        );
        assert.equal(nextRes.status, 201);
        // Verifica rotação do primeiro turno
        const expectedStarter = nextRes.data.game.roundNumber % 2 === 1 ? players[0].id : players[1].id;
        assert.equal(nextRes.data.game.turnOrder[0], expectedStarter);
        currentMd3 = await playRoundViaHttp({
          baseUrl,
          graph,
          game: nextRes.data.game,
          tokensByPlayerId,
        });
      }

      assert.equal(currentMd3.series?.status, 'finished');
      const md3ChampScore = currentMd3.series?.scores.find(
        (s) => s.playerId === currentMd3.series?.winnerPlayerId
      );
      assert.equal(md3ChampScore?.wins, 2);

      // Sala voltou para waiting e série finalizada não aceita nova rodada
      const roomAfterMd3 = await apiJson<{ room: { status: string } }>(
        baseUrl,
        `/api/v1/rooms/${codeMd3}`,
        { token: players[0].token }
      );
      assert.equal(roomAfterMd3.data.room.status, 'waiting');

      const afterEnd = await apiJson<{ code: string }>(
        baseUrl,
        `/api/v1/rooms/${codeMd3}/rounds/next`,
        { method: 'POST', token: players[0].token }
      );
      assert.equal(afterEnd.status, 409);
      assert.equal(afterEnd.data.code, 'SERIES_ALREADY_FINISHED');

      // === 2. BEST OF 5 (3 jogadores + empate) rodando em paralelo com === 3. BEST OF 7 (8 jogadores) ===
      const createMd5 = await apiJson<{ room: { code: string } }>(baseUrl, '/api/v1/rooms', {
        method: 'POST',
        token: players[2].token,
        body: { visibility: 'private', difficulty: 'facil', seriesFormat: 'best_of_5', maxPlayers: 3 },
      });
      const codeMd5 = createMd5.data.room.code;
      createdRoomCodes.push(codeMd5);
      await apiJson(baseUrl, '/api/v1/rooms/join', {
        method: 'POST',
        token: players[3].token,
        body: { code: codeMd5 },
      });
      await apiJson(baseUrl, '/api/v1/rooms/join', {
        method: 'POST',
        token: players[4].token,
        body: { code: codeMd5 },
      });
      const startMd5 = await apiJson<{ game: PublicMultiplayerGame }>(
        baseUrl,
        `/api/v1/rooms/${codeMd5}/start`,
        { method: 'POST', token: players[2].token }
      );
      let gMd5 = startMd5.data.game;
      assert.equal(gMd5.series?.targetWins, 3);

      // Simula 1 rodada empatada (maxJumps=1) no meio da MD5
      await prisma.multiplayerGame.update({ where: { id: gMd5.id }, data: { maxJumps: 1 } });
      const drawNeighbor = graph
        .getNeighbors(gMd5.startWord)
        .find((w) => w !== gMd5.targetWord)!;
      const drawMove = await apiJson<{ game: PublicMultiplayerGame }>(
        baseUrl,
        `/api/v1/games/${gMd5.id}/moves`,
        {
          method: 'POST',
          token: tokensByPlayerId.get(gMd5.currentTurnPlayerId)!,
          body: { word: drawNeighbor, turnVersion: gMd5.turnVersion },
        }
      );
      assert.equal(drawMove.data.game.result, 'no_winner');
      assert.equal(drawMove.data.game.series?.scores.every((s) => s.wins === 0), true);
      gMd5 = drawMove.data.game;

      while (gMd5.series?.status !== 'finished') {
        const nextRes = await apiJson<{ game: PublicMultiplayerGame }>(
          baseUrl,
          `/api/v1/rooms/${codeMd5}/rounds/next`,
          { method: 'POST', token: players[2].token }
        );
        assert.equal(nextRes.status, 201);
        gMd5 = await playRoundViaHttp({
          baseUrl,
          graph,
          game: nextRes.data.game,
          tokensByPlayerId,
        });
      }
      assert.equal(
        gMd5.series?.scores.find((s) => s.playerId === gMd5.series?.winnerPlayerId)?.wins,
        3
      );

      // === 3. BEST OF 7 (8 jogadores) ===
      const createMd7 = await apiJson<{ room: { code: string } }>(baseUrl, '/api/v1/rooms', {
        method: 'POST',
        token: players[0].token,
        body: { visibility: 'private', difficulty: 'facil', seriesFormat: 'best_of_7', maxPlayers: 8 },
      });
      const codeMd7 = createMd7.data.room.code;
      createdRoomCodes.push(codeMd7);
      for (let i = 1; i < 8; i++) {
        await apiJson(baseUrl, '/api/v1/rooms/join', {
          method: 'POST',
          token: players[i].token,
          body: { code: codeMd7 },
        });
      }
      const startMd7 = await apiJson<{ game: PublicMultiplayerGame }>(
        baseUrl,
        `/api/v1/rooms/${codeMd7}/start`,
        { method: 'POST', token: players[0].token }
      );
      let gMd7 = startMd7.data.game;
      assert.equal(gMd7.series?.targetWins, 4);
      assert.equal(gMd7.participants.length, 8);

      gMd7 = await playRoundViaHttp({ baseUrl, graph, game: gMd7, tokensByPlayerId });
      while (gMd7.series?.status !== 'finished') {
        const nextRes = await apiJson<{ game: PublicMultiplayerGame }>(
          baseUrl,
          `/api/v1/rooms/${codeMd7}/rounds/next`,
          { method: 'POST', token: players[0].token }
        );
        assert.equal(nextRes.status, 201);
        gMd7 = await playRoundViaHttp({
          baseUrl,
          graph,
          game: nextRes.data.game,
          tokensByPlayerId,
        });
      }
      assert.equal(
        gMd7.series?.scores.find((s) => s.playerId === gMd7.series?.winnerPlayerId)?.wins,
        4
      );
    } finally {
      await app.close();
      await prisma.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma.$disconnect();
    }
  });

  it('deve recuperar desconexão entre rodadas, desconexão do host, saída definitiva e timers após reinicialização da API', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma1 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma1.$connect();
    const playerStore = new PrismaPlayerStore(prisma1);
    const roomStore = new PrismaRoomStore(prisma1);
    const mpStore = new PrismaMultiplayerStore(prisma1);
    const graph = createTestGraph();
    const generator = new ChallengeGenerator(graph);

    const createdRoomCodes: string[] = [];
    const createdPlayerIds: string[] = [];

    try {
      const p1 = await playerStore.register({ nickname: 'Rec_Host', avatarId: 'owl' });
      const p2 = await playerStore.register({ nickname: 'Rec_P2', avatarId: 'cat' });
      const p3 = await playerStore.register({ nickname: 'Rec_P3', avatarId: 'bear' });
      createdPlayerIds.push(p1.player.id, p2.player.id, p3.player.id);

      const room = await roomStore.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        seriesFormat: 'best_of_3',
        maxPlayers: 4,
      });
      createdRoomCodes.push(room.code);
      await roomStore.joinRoom(p2.player.id, room.code);
      await roomStore.joinRoom(p3.player.id, room.code);

      const r1 = await mpStore.startGame({
        roomCode: room.code,
        hostPlayerId: p1.player.id,
        generator,
        graph,
      });

      // 1. Simula desconexão do jogador da vez durante a rodada + recuperação de timer após restart da API
      await mpStore.syncConnectionState(r1.id, r1.currentTurnPlayerId, 'disconnected');
      await prisma1.multiplayerGame.update({
        where: { id: r1.id },
        data: { turnStartedAt: new Date(Date.now() - 59_950) },
      });

      await prisma1.$disconnect();
      const prisma2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await prisma2.$connect();
      const mpStore2 = new PrismaMultiplayerStore(prisma2);
      const roomStore2 = new PrismaRoomStore(prisma2);
      const sseHub2 = new MultiplayerSseHub(60_000);

      try {
        const recoveredTimers = await sseHub2.recoverActiveTimers(mpStore2);
        assert.ok(recoveredTimers >= 1);

        // Aguarda timeout expirar (50ms restantes + margem) e confirma passagem de turno
        await new Promise((resolve) => setTimeout(resolve, 200));
        const afterTimeout = await mpStore2.getGameById(r1.id, p2.player.id);
        assert.ok(afterTimeout);
        assert.equal(afterTimeout.turnVersion, 2);
        assert.notEqual(afterTimeout.currentTurnPlayerId, r1.currentTurnPlayerId);

        // Reconecta P1 e conclui Rodada 1
        await mpStore2.syncConnectionState(r1.id, p1.player.id, 'connected');
        let g = (await mpStore2.getGameById(r1.id, p1.player.id))!;
        const bfs = findShortestPath(graph, g.startWord, g.targetWord, { maxDepth: 10 });
        for (const w of bfs.path.slice(1)) {
          if (g.status !== 'active') break;
          const res = await mpStore2.submitMove({
            gameId: g.id,
            playerId: g.currentTurnPlayerId,
            word: w,
            expectedTurnVersion: g.turnVersion,
            graph,
          });
          g = res.game;
        }
        assert.equal(g.status, 'finished');

        // 2. Desconexão e reconexão ENTRE RODADAS (quando status === 'finished')
        const discBetween = await mpStore2.syncConnectionState(g.id, p2.player.id, 'disconnected');
        assert.ok(discBetween);
        assert.equal(discBetween.changed, true);

        // Enquanto P2 está desconectado, startNextRound deve recusar
        await assert.rejects(
          () =>
            mpStore2.startNextRound({
              roomCode: room.code,
              hostPlayerId: p1.player.id,
              generator,
              graph,
            }),
          { code: 'PLAYERS_NOT_CONNECTED' }
        );

        // P2 reconecta entre rodadas -> status volta para connected!
        const reconnBetween = await mpStore2.syncConnectionState(g.id, p2.player.id, 'connected');
        assert.ok(reconnBetween);
        assert.equal(reconnBetween.changed, true);

        // 3. Host abandona definitivamente a sala -> host é transferido e novo host inicia Rodada 2!
        const leaveRes = await roomStore2.leaveRoom(p1.player.id, room.code);
        assert.equal(leaveRes.hostChanged, true);
        assert.ok(leaveRes.newHostPlayerId);

        const { game: r2 } = await mpStore2.startNextRound({
          roomCode: room.code,
          hostPlayerId: leaveRes.newHostPlayerId!,
          generator,
          graph,
        });
        assert.equal(r2.roundNumber, 2);
        assert.equal(r2.participants.length, 2);
      } finally {
        sseHub2.closeAll();
        await prisma2.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
        await prisma2.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
        await prisma2.$disconnect();
      }
    } catch (err) {
      await prisma1.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma1.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma1.$disconnect().catch(() => {});
      throw err;
    }
  });
});
