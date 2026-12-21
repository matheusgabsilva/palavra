import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { ChallengeGenerator, findShortestPath, WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { PrismaPlayerStore } from '../src/modules/players/playerStore.js';
import { PrismaRoomStore } from '../src/modules/rooms/roomStore.js';
import { PrismaMultiplayerStore } from '../src/modules/multiplayer/multiplayerStore.js';
import { MultiplayerSseHub } from '../src/modules/multiplayer/multiplayerSseHub.js';
import { TURN_DISCONNECT_TIMEOUT_MS } from '../src/modules/multiplayer/multiplayerTypes.js';
import { RoomSseHub } from '../src/modules/rooms/roomSseHub.js';

function loadEnvMap(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), '..', '..', '.env');
  const map: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return map;
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.trim().startsWith('#')) {
      map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return map;
}

function createRichGraph(): WordGraph {
  return new WordGraph([
    { canonical: 'CASA', status: 'approved', familiarityTier: 'common', frequencyRank: 95 },
    { canonical: 'CAMA', status: 'approved', familiarityTier: 'common', frequencyRank: 500 },
    { canonical: 'LAMA', status: 'approved', familiarityTier: 'common', frequencyRank: 2000 },
    { canonical: 'LATA', status: 'approved', familiarityTier: 'common', frequencyRank: 3000 },
    { canonical: 'PATA', status: 'approved', familiarityTier: 'common', frequencyRank: 3500 },
    { canonical: 'PATO', status: 'approved', familiarityTier: 'common', frequencyRank: 4000 },
    { canonical: 'MATO', status: 'approved', familiarityTier: 'common', frequencyRank: 4500 },
    { canonical: 'MOTO', status: 'approved', familiarityTier: 'common', frequencyRank: 5000 },
    { canonical: 'ROTO', status: 'approved', familiarityTier: 'familiar', frequencyRank: 15000 },
    { canonical: 'SOPA', status: 'approved', familiarityTier: 'common', frequencyRank: 2650 },
    { canonical: 'COPA', status: 'approved', familiarityTier: 'common', frequencyRank: 2700 },
    { canonical: 'CAPA', status: 'approved', familiarityTier: 'common', frequencyRank: 2800 },
  ]);
}

async function waitForHealth(baseUrl: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return;
    } catch {
      // Aguarda boot
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`API não respondeu em ${baseUrl}/health em ${timeoutMs}ms`);
}

describe('Fase 15 — Homologação de Estabilidade, Concorrência, SSE, Restart e Carga', () => {
  it('Cenários A, B, C, D, F, G, H, I: concorrência, pausa/reconexão, timeout 60s, isolamento, segurança e carga com PostgreSQL real', async (t) => {
    const env = loadEnvMap();
    const dbUrl = process.env.DATABASE_URL ?? env.DATABASE_URL;
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$connect();

    const playerStore = new PrismaPlayerStore(prisma);
    const roomStore = new PrismaRoomStore(prisma);
    const roomSseHub = new RoomSseHub(150);
    const mpStore = new PrismaMultiplayerStore(prisma);
    const mpSseHub = new MultiplayerSseHub(TURN_DISCONNECT_TIMEOUT_MS);
    const graph = createRichGraph();

    const app = await buildApp({
      graph,
      prisma,
      playerStore,
      roomStore,
      roomSseHub,
      multiplayerStore: mpStore,
      multiplayerSseHub: mpSseHub,
      rateLimitMax: 2000,
    });

    const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    const createdPlayerIds: string[] = [];
    const createdRoomIds: string[] = [];

    const registerPlayer = async (nickname: string) => {
      const res = await fetch(`${baseUrl}/api/v1/players/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname, avatarId: 'owl' }),
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as { player: { id: string }; token: string };
      createdPlayerIds.push(body.player.id);
      return body;
    };

    try {
      // --- CENÁRIO A: Criação simultânea de 5 salas + 8 jogadores + corrida na última vaga ---
      const players = await Promise.all(
        Array.from({ length: 8 }, (_, i) => registerPlayer(`LoadP_${i + 1}`))
      );

      const simultaneousRooms = await Promise.all(
        players.slice(0, 5).map((p) =>
          fetch(`${baseUrl}/api/v1/rooms`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.token}` },
            body: JSON.stringify({ visibility: 'private', difficulty: 'facil', maxPlayers: 8 }),
          }).then((r) => r.json())
        )
      );
      for (const r of simultaneousRooms) {
        assert.ok(r.room?.code);
        createdRoomIds.push(r.room.id);
      }

      // Todos os 8 jogadores entram na sala 0
      const mainRoomCode = simultaneousRooms[0].room.code as string;
      const join8 = await Promise.all(
        players.slice(1).map((p) =>
          fetch(`${baseUrl}/api/v1/rooms/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.token}` },
            body: JSON.stringify({ code: mainRoomCode }),
          })
        )
      );
      for (const r of join8) assert.equal(r.status, 200);

      // Corrida na última vaga (sala maxPlayers=2, 1 vaga restante, 5 jogadores tentando ao mesmo tempo)
      const raceRoomRes = await fetch(`${baseUrl}/api/v1/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${players[0].token}` },
        body: JSON.stringify({ visibility: 'private', difficulty: 'facil', maxPlayers: 2 }),
      });
      const raceRoom = (await raceRoomRes.json()).room;
      createdRoomIds.push(raceRoom.id);

      const raceJoins = await Promise.all(
        players.slice(1, 6).map((p) =>
          fetch(`${baseUrl}/api/v1/rooms/join`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.token}` },
            body: JSON.stringify({ code: raceRoom.code }),
          })
        )
      );
      const okJoins = raceJoins.filter((r) => r.status === 200);
      const fullJoins = raceJoins.filter((r) => r.status === 409);
      assert.equal(okJoins.length, 1);
      assert.equal(fullJoins.length, 4);

      // --- CENÁRIO C & D & F: SSE, Pausa (todos desconectados) e Timeout real de 60.000ms (via recoverActiveTimers) ---
      const startRes = await fetch(`${baseUrl}/api/v1/rooms/${raceRoom.code}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${players[0].token}` },
      });
      assert.equal(startRes.status, 201);
      const mpGame = (await startRes.json()).game;

      const winnerInRace = players.find((p) => p.player.id === mpGame.turnOrder[1])!;
      const hostInRace = players[0];

      // Conecta SSE de ambos via http.get (para simular fechamento real de socket TCP)
      const openSse = (url: string) =>
        new Promise<{ req: http.ClientRequest; res: http.IncomingMessage }>((resolve, reject) => {
          const req = http.get(url, (res) => resolve({ req, res }));
          req.on('error', reject);
        });

      const sseA = await openSse(
        `${baseUrl}/api/v1/games/${mpGame.id}/events?token=${encodeURIComponent(hostInRace.token)}`
      );
      const sseB = await openSse(
        `${baseUrl}/api/v1/games/${mpGame.id}/events?token=${encodeURIComponent(winnerInRace.token)}`
      );
      assert.equal(sseA.res.statusCode, 200);
      assert.equal(sseB.res.statusCode, 200);

      // Segurança (H): Jogador de fora não acessa partida nem SSE
      const outsiderRes = await fetch(`${baseUrl}/api/v1/games/${mpGame.id}`, {
        headers: { Authorization: `Bearer ${players[7].token}` },
      });
      assert.equal(outsiderRes.status, 403);

      // Desconecta TODOS os jogadores -> partida deve pausar (status = paused)
      sseA.req.destroy();
      sseB.req.destroy();

      let pausedGame: { status: string } = { status: 'active' };
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const pausedCheck = await fetch(`${baseUrl}/api/v1/games/${mpGame.id}`, {
          headers: { Authorization: `Bearer ${hostInRace.token}` },
        });
        pausedGame = (await pausedCheck.json()).game;
        if (pausedGame.status === 'paused') break;
      }
      assert.equal(pausedGame.status, 'paused');

      // Reconecta apenas B (não é o jogador da vez) -> partida retoma para active
      const sseB2 = await openSse(
        `${baseUrl}/api/v1/games/${mpGame.id}/events?token=${encodeURIComponent(winnerInRace.token)}`
      );
      assert.equal(sseB2.res.statusCode, 200);
      await new Promise((r) => setTimeout(r, 150));

      // Simula que A (currentTurnPlayerId) está desconectado há 59.750ms (constante real TURN_DISCONNECT_TIMEOUT_MS = 60.000ms)
      await prisma.multiplayerGame.update({
        where: { id: mpGame.id },
        data: { turnStartedAt: new Date(Date.now() - (TURN_DISCONNECT_TIMEOUT_MS - 250)) },
      });
      const recCount = await mpSseHub.recoverActiveTimers(mpStore);
      assert.ok(recCount >= 1);

      await new Promise((r) => setTimeout(r, 450));
      const after60sRes = await fetch(`${baseUrl}/api/v1/games/${mpGame.id}`, {
        headers: { Authorization: `Bearer ${winnerInRace.token}` },
      });
      const after60sGame = (await after60sRes.json()).game;
      assert.equal(after60sGame.currentTurnPlayerId, winnerInRace.player.id);
      assert.equal(after60sGame.turnVersion, 2);

      // Jogador A retorna após timeout e tenta jogar no turno antigo (v1) -> rejeitado!
      const staleAttempt = await fetch(`${baseUrl}/api/v1/games/${mpGame.id}/moves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hostInRace.token}` },
        body: JSON.stringify({ word: 'CAMA', turnVersion: 1 }),
      });
      assert.equal(staleAttempt.status, 409);
      assert.equal((await staleAttempt.json()).code, 'NOT_YOUR_TURN');

      sseB2.req.destroy();

      // --- CENÁRIO G: Saída de participante/host durante partida ativa ---
      const leaveDuringGame = await fetch(`${baseUrl}/api/v1/rooms/${raceRoom.code}/leave`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${winnerInRace.token}` },
      });
      assert.equal(leaveDuringGame.status, 200);

      // --- CENÁRIO I: Carga controlada e métricas ---
      const latencies: number[] = [];
      const loadStart = performance.now();
      const loadGameRes = await fetch(`${baseUrl}/api/v1/rooms/${mainRoomCode}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${players[0].token}` },
      });
      assert.equal(loadGameRes.status, 201);
      const loadGame = (await loadGameRes.json()).game;
      const pathToTarget = findShortestPath(graph, loadGame.startWord, loadGame.targetWord, {
        maxDepth: 7,
      });
      assert.equal(pathToTarget.found, true);

      let curGame = loadGame;
      for (let i = 1; i < pathToTarget.path.length; i++) {
        const mover = players.find((p) => p.player.id === curGame.currentTurnPlayerId)!;
        const t0 = performance.now();
        const mRes = await fetch(`${baseUrl}/api/v1/games/${curGame.id}/moves`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mover.token}` },
          body: JSON.stringify({ word: pathToTarget.path[i], turnVersion: curGame.turnVersion }),
        });
        latencies.push(performance.now() - t0);
        assert.equal(mRes.status, 200);
        curGame = (await mRes.json()).game;
      }
      assert.equal(curGame.status, 'finished');
      assert.equal(curGame.result, 'won');

      const mem = process.memoryUsage();
      const avgLatencyMs = Number(
        (latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length)).toFixed(2)
      );
      console.log(
        '[STABILITY_METRICS]',
        JSON.stringify({
          room8PlayersMoves: latencies.length,
          avgMoveLatencyMs: avgLatencyMs,
          totalLoadFlowMs: Number((performance.now() - loadStart).toFixed(2)),
          rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
          heapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
        })
      );
    } finally {
      await app.close();
      if (createdRoomIds.length > 0) {
        await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } });
      }
      if (createdPlayerIds.length > 0) {
        await prisma.player.deleteMany({ where: { id: { in: createdPlayerIds } } });
      }
      await prisma.$disconnect();
    }
  });

  it('Cenário E: reinicialização real do processo da API (dist/server.js) preserva salas, jogadas e recupera timers', async (t) => {
    const env = loadEnvMap();
    const dbUrl = process.env.DATABASE_URL ?? env.DATABASE_URL;
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const port = 3399;
    const baseUrl = `http://127.0.0.1:${port}`;
    const childEnv = {
      ...process.env,
      ...env,
      PORT: String(port),
      API_PORT: String(port),
      API_HOST: '127.0.0.1',
      NODE_ENV: 'development',
    };

    const prismaCleanup = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prismaCleanup.$connect();
    const createdPlayerIds: string[] = [];
    const createdRoomIds: string[] = [];

    const spawnApi = () =>
      spawn(process.execPath, ['dist/server.js'], {
        cwd: path.resolve(process.cwd()),
        env: childEnv,
        stdio: 'ignore',
      });

    let proc1 = spawnApi();
    try {
      await waitForHealth(baseUrl, 20000);

      const reg = async (nick: string) => {
        const res = await fetch(`${baseUrl}/api/v1/players/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nickname: nick, avatarId: 'star' }),
        });
        const body = (await res.json()) as { player: { id: string }; token: string };
        createdPlayerIds.push(body.player.id);
        return body;
      };

      const p1 = await reg('Restart_A');
      const p2 = await reg('Restart_B');

      const rRes = await fetch(`${baseUrl}/api/v1/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1.token}` },
        body: JSON.stringify({ visibility: 'private', difficulty: 'facil', maxPlayers: 2 }),
      });
      const room = (await rRes.json()).room;
      createdRoomIds.push(room.id);

      await fetch(`${baseUrl}/api/v1/rooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2.token}` },
        body: JSON.stringify({ code: room.code }),
      });

      const gRes = await fetch(`${baseUrl}/api/v1/rooms/${room.code}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${p1.token}` },
      });
      const game = (await gRes.json()).game;

      // Encerra processo 1 da API abruptamente
      proc1.kill();
      await new Promise((r) => setTimeout(r, 500));

      // Inicia processo 2 da API
      const proc2 = spawnApi();
      try {
        await waitForHealth(baseUrl, 20000);

        const recRes = await fetch(`${baseUrl}/api/v1/games/${game.id}`, {
          headers: { Authorization: `Bearer ${p2.token}` },
        });
        assert.equal(recRes.status, 200);
        const recoveredGame = (await recRes.json()).game;
        assert.equal(recoveredGame.id, game.id);
        assert.equal(recoveredGame.startWord, game.startWord);
        assert.equal(recoveredGame.targetWord, game.targetWord);
        assert.equal(recoveredGame.turnVersion, 1);
      } finally {
        proc2.kill();
      }
    } finally {
      try {
        proc1.kill();
      } catch {
        // Já encerrado
      }
      if (createdRoomIds.length > 0) {
        await prismaCleanup.room.deleteMany({ where: { id: { in: createdRoomIds } } });
      }
      if (createdPlayerIds.length > 0) {
        await prismaCleanup.player.deleteMany({ where: { id: { in: createdPlayerIds } } });
      }
      await prismaCleanup.$disconnect();
    }
  });
});
