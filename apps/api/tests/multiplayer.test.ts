import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ChallengeGenerator, WordGraph } from '@chegar/game-engine';
import { PrismaPlayerStore } from '../src/modules/players/playerStore.js';
import { PrismaRoomStore } from '../src/modules/rooms/roomStore.js';
import { PrismaMultiplayerStore } from '../src/modules/multiplayer/multiplayerStore.js';
import { MultiplayerSseHub } from '../src/modules/multiplayer/multiplayerSseHub.js';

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
  // Cadeia linear CASA -> CAMA -> LAMA -> LATA -> PATA -> PATO -> MATO -> MOTO -> ROTO (8 saltos)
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

describe('Motor Multiplayer por Turnos — Fase 14', () => {
  it('deve validar turnos, concorrência, vitória, limite de saltos, timeout e persistência real no PostgreSQL', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma1 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma1.$connect();
    const playerStore = new PrismaPlayerStore(prisma1);
    const roomStore = new PrismaRoomStore(prisma1);
    const mpStore1 = new PrismaMultiplayerStore(prisma1);
    const graph = createTestGraph();
    const generator = new ChallengeGenerator(graph);

    const p1 = await playerStore.register({ nickname: 'MP_Host', avatarId: 'owl' });
    const p2 = await playerStore.register({ nickname: 'MP_Guest', avatarId: 'fox' });
    const roomIds: string[] = [];

    try {
      // --- CENÁRIO 1: Turnos, erros sem consumo de turno, concorrência, reinicialização e vitória ---
      const room1 = await roomStore.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        maxPlayers: 2,
      });
      roomIds.push(room1.id);
      await roomStore.joinRoom(p2.player.id, room1.code);

      const game1 = await mpStore1.startGame({
        roomCode: room1.code,
        hostPlayerId: p1.player.id,
        generator,
        graph,
      });

      assert.equal(game1.status, 'active');
      assert.equal(game1.turnVersion, 1);
      assert.equal(game1.currentTurnPlayerId, p1.player.id);

      // Jogada fora do turno -> NOT_YOUR_TURN
      await assert.rejects(
        () =>
          mpStore1.submitMove({
            gameId: game1.id,
            playerId: p2.player.id,
            word: 'XXXX',
            expectedTurnVersion: 1,
            graph,
          }),
        /sua vez/i
      );

      // Jogada inválida do jogador atual NÃO consome turno nem altera turnVersion
      const invalidOneLetter = (game1.startWord[0] === 'Z' ? 'X' : 'Z') + game1.startWord.slice(1);
      await assert.rejects(
        () =>
          mpStore1.submitMove({
            gameId: game1.id,
            playerId: p1.player.id,
            word: invalidOneLetter,
            expectedTurnVersion: 1,
            graph,
          }),
        /dicionário/i
      );

      // Descobre um vizinho válido de startWord (que não encerre imediatamente, quando possível)
      const neighbors = graph.getNeighbors(game1.startWord);
      assert.ok(neighbors.length >= 1);
      const step1 = neighbors.find((n) => n !== game1.targetWord) ?? neighbors[0];

      // Concorrência: 2 requisições simultâneas para o mesmo turno -> apenas 1 aceita!
      const race = await Promise.allSettled([
        mpStore1.submitMove({
          gameId: game1.id,
          playerId: p1.player.id,
          word: step1,
          expectedTurnVersion: 1,
          graph,
        }),
        mpStore1.submitMove({
          gameId: game1.id,
          playerId: p1.player.id,
          word: step1,
          expectedTurnVersion: 1,
          graph,
        }),
      ]);
      assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(race.filter((r) => r.status === 'rejected').length, 1);

      // Reinicia PrismaClient e verifica persistência
      await prisma1.$disconnect();
      const prisma2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await prisma2.$connect();
      const mpStore2 = new PrismaMultiplayerStore(prisma2);

      const recovered = await mpStore2.getGameById(game1.id, p2.player.id);
      assert.ok(recovered);
      assert.equal(recovered.turnVersion, 2);
      assert.equal(recovered.currentTurnPlayerId, p2.player.id);
      assert.equal(recovered.totalMoves, 1);

      // Jogada com turnVersion desatualizada -> STALE_TURN_VERSION
      await assert.rejects(
        () =>
          mpStore2.submitMove({
            gameId: game1.id,
            playerId: p2.player.id,
            word: step1,
            expectedTurnVersion: 1,
            graph,
          }),
        /atualizado/i
      );

      // Palavra repetida -> WORD_ALREADY_USED
      await assert.rejects(
        () =>
          mpStore2.submitMove({
            gameId: game1.id,
            playerId: p2.player.id,
            word: game1.startWord,
            expectedTurnVersion: 2,
            graph,
          }),
        /já passou/i
      );

      // --- CENÁRIO 2: Desconexão, pausa, timeout de turno e recuperação de timers ---
      const syncDisc = await mpStore2.syncConnectionState(game1.id, p2.player.id, 'disconnected');
      assert.ok(syncDisc);
      assert.equal(syncDisc.game.status, 'active'); // p1 ainda conectado

      const hub = new MultiplayerSseHub(120); // 120ms para teste rápido
      const recoveredTimersCount = await hub.recoverActiveTimers(mpStore2);
      assert.ok(recoveredTimersCount >= 1);

      await new Promise((r) => setTimeout(r, 220));
      const afterTimeout = await mpStore2.getGameById(game1.id, p1.player.id);
      assert.ok(afterTimeout);
      assert.equal(afterTimeout.currentTurnPlayerId, p1.player.id);
      assert.equal(afterTimeout.turnVersion, 3);
      hub.closeAll();

      // Reconecta p2 e testa vitória direta criando uma sala com grafo de distância 1
      await mpStore2.syncConnectionState(game1.id, p2.player.id, 'connected');
      const winGraph = new WordGraph([
        { canonical: 'CASA', status: 'approved' },
        { canonical: 'CAMA', status: 'approved' },
      ]);
      const winGen = new ChallengeGenerator(winGraph);
      const roomStore2 = new PrismaRoomStore(prisma2);
      const room2 = await roomStore2.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        maxPlayers: 2,
      });
      roomIds.push(room2.id);
      await roomStore2.joinRoom(p2.player.id, room2.code);
      const winGame = await mpStore2.startGame({
        roomCode: room2.code,
        hostPlayerId: p1.player.id,
        generator: winGen,
        graph: winGraph,
      });

      const winRes = await mpStore2.submitMove({
        gameId: winGame.id,
        playerId: p1.player.id,
        word: winGame.targetWord,
        expectedTurnVersion: 1,
        graph: winGraph,
      });
      assert.equal(winRes.outcome, 'won');
      assert.equal(winRes.game.status, 'finished');
      assert.equal(winRes.game.result, 'won');
      assert.equal(winRes.game.winnerPlayerId, p1.player.id);

      // Bloqueia jogadas após vitória
      await assert.rejects(
        () =>
          mpStore2.submitMove({
            gameId: winGame.id,
            playerId: p2.player.id,
            word: 'CASA',
            expectedTurnVersion: 2,
            graph: winGraph,
          }),
        /encerrada/i
      );

      // --- CENÁRIO 3: Encerramento por limite de saltos (no_winner) ---
      const room3 = await roomStore2.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        maxPlayers: 2,
      });
      roomIds.push(room3.id);
      await roomStore2.joinRoom(p2.player.id, room3.code);

      // Força um jogo de 7 saltos onde alternamos palavras sem atingir o alvo
      const limitGraph = new WordGraph([
        { canonical: 'CASA', status: 'approved' },
        { canonical: 'CAMA', status: 'approved' },
        { canonical: 'LAMA', status: 'approved' },
        { canonical: 'LATA', status: 'approved' },
        { canonical: 'PATA', status: 'approved' },
        { canonical: 'PATO', status: 'approved' },
        { canonical: 'MATO', status: 'approved' },
        { canonical: 'MOTO', status: 'approved' },
        { canonical: 'ROTO', status: 'approved' },
        { canonical: 'ROSA', status: 'approved' },
      ]);
      const createdLimit = await prisma2.multiplayerGame.create({
        data: {
          roomId: room3.id,
          difficulty: 'facil',
          startWord: 'CASA',
          targetWord: 'ROSA',
          optimalDistance: 4,
          maxJumps: 7,
          status: 'active',
          turnOrder: [p1.player.id, p2.player.id],
          currentTurnIndex: 0,
          currentTurnPlayerId: p1.player.id,
          turnVersion: 1,
          totalMoves: 0,
        },
      });
      const nonWinningMoves = ['CAMA', 'LAMA', 'LATA', 'PATA', 'PATO', 'MATO', 'MOTO'];
      for (let i = 0; i < nonWinningMoves.length; i++) {
        const mover = i % 2 === 0 ? p1.player.id : p2.player.id;
        const res = await mpStore2.submitMove({
          gameId: createdLimit.id,
          playerId: mover,
          word: nonWinningMoves[i],
          expectedTurnVersion: i + 1,
          graph: limitGraph,
        });
        if (i === nonWinningMoves.length - 1) {
          assert.equal(res.outcome, 'no_winner');
          assert.equal(res.game.status, 'finished');
          assert.equal(res.game.result, 'no_winner');
          assert.equal(res.game.winnerPlayerId, null);
        }
      }

      await prisma2.$disconnect();
    } finally {
      const cleanup = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await cleanup.$connect();
      if (roomIds.length > 0) {
        await cleanup.room.deleteMany({ where: { id: { in: roomIds } } });
      }
      await cleanup.player.deleteMany({
        where: { id: { in: [p1.player.id, p2.player.id] } },
      });
      await cleanup.$disconnect();
    }
  });
});
