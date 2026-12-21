import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { ChallengeGenerator, WordGraph, findShortestPath } from '@chegar/game-engine';
import { PrismaPlayerStore } from '../src/modules/players/playerStore.js';
import { PrismaRoomStore } from '../src/modules/rooms/roomStore.js';
import { PrismaMultiplayerStore } from '../src/modules/multiplayer/multiplayerStore.js';
import { MultiplayerDomainError } from '../src/modules/multiplayer/multiplayerTypes.js';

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

async function playRoundToWinner(params: {
  store: PrismaMultiplayerStore;
  graph: WordGraph;
  gameId: string;
}) {
  let game = (await params.store.getGameById(params.gameId, ''))!;
  const bfs = findShortestPath(params.graph, game.startWord, game.targetWord, { maxDepth: 10 });
  assert.equal(bfs.found, true, `Deve existir caminho de ${game.startWord} para ${game.targetWord}`);
  const steps = bfs.path.slice(1);

  for (const wordToPlay of steps) {
    if (game.status !== 'active') break;
    const res = await params.store.submitMove({
      gameId: game.id,
      playerId: game.currentTurnPlayerId,
      word: wordToPlay,
      expectedTurnVersion: game.turnVersion,
      graph: params.graph,
    });
    game = res.game;
  }

  return game;
}

describe('Séries Multiplayer (Melhor de 3, 5 e 7) — Fase 18B', () => {
  it('deve validar Melhor de 3, 5 e 7, concorrência de rodadas, empate, continuidade da sala, nova série e persistência no PostgreSQL', async (t) => {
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
      // 1. Cria 3 jogadores
      const p1 = await playerStore.register({ nickname: 'Ser_Host', avatarId: 'owl' });
      const p2 = await playerStore.register({ nickname: 'Ser_Guest2', avatarId: 'fox' });
      const p3 = await playerStore.register({ nickname: 'Ser_Guest3', avatarId: 'cat' });
      createdPlayerIds.push(p1.player.id, p2.player.id, p3.player.id);

      // 2. Host cria sala com Melhor de 3 e depois altera para Melhor de 5 e de volta para Melhor de 3 no lobby
      const room = await roomStore.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        seriesFormat: 'best_of_3',
        maxPlayers: 8,
      });
      createdRoomCodes.push(room.code);
      assert.equal(room.seriesFormat, 'best_of_3');
      assert.equal(room.targetWins, 2);

      const updatedToMd5 = await roomStore.updateRoom({
        playerId: p1.player.id,
        code: room.code,
        seriesFormat: 'best_of_5',
      });
      assert.equal(updatedToMd5.seriesFormat, 'best_of_5');
      assert.equal(updatedToMd5.targetWins, 3);

      const updatedToMd7 = await roomStore.updateRoom({
        playerId: p1.player.id,
        code: room.code,
        seriesFormat: 'best_of_7',
      });
      assert.equal(updatedToMd7.seriesFormat, 'best_of_7');
      assert.equal(updatedToMd7.targetWins, 4);

      const backToMd3 = await roomStore.updateRoom({
        playerId: p1.player.id,
        code: room.code,
        seriesFormat: 'best_of_3',
      });
      assert.equal(backToMd3.targetWins, 2);

      // Convidados entram
      await roomStore.joinRoom(p2.player.id, room.code);
      await roomStore.joinRoom(p3.player.id, room.code);

      // Convidado não pode alterar formato
      await assert.rejects(
        () =>
          roomStore.updateRoom({
            playerId: p2.player.id,
            code: room.code,
            seriesFormat: 'best_of_7',
          }),
        { code: 'FORBIDDEN_HOST_ONLY' }
      );

      // 3. Inicia a série (Rodada 1)
      const r1 = await mpStore.startGame({
        roomCode: room.code,
        hostPlayerId: p1.player.id,
        generator,
        graph,
      });
      assert.equal(r1.roundNumber, 1);
      assert.equal(r1.series?.format, 'best_of_3');
      assert.equal(r1.series?.targetWins, 2);
      assert.equal(r1.series?.status, 'in_progress');
      assert.equal(r1.series?.scores.length, 3);

      // Formato fica bloqueado após início
      await assert.rejects(
        () =>
          roomStore.updateRoom({
            playerId: p1.player.id,
            code: room.code,
            seriesFormat: 'best_of_5',
          }),
        { code: 'ROOM_NOT_WAITING' }
      );

      // 4. Rodada 1: algum participante vence e recebe 1 ponto
      const r1Finished = await playRoundToWinner({
        store: mpStore,
        graph,
        gameId: r1.id,
      });
      assert.equal(r1Finished.status, 'finished');
      assert.equal(r1Finished.result, 'won');
      assert.ok(r1Finished.winnerPlayerId);
      assert.equal(r1Finished.series?.status, 'in_progress');
      const r1WinnerScore = r1Finished.series?.scores.find(
        (s) => s.playerId === r1Finished.winnerPlayerId
      );
      assert.equal(r1WinnerScore?.wins, 1);

      // Tentativa de pontuar novamente na rodada encerrada é bloqueada
      await assert.rejects(
        () =>
          mpStore.submitMove({
            gameId: r1Finished.id,
            playerId: r1Finished.currentTurnPlayerId,
            word: r1Finished.targetWord,
            expectedTurnVersion: r1Finished.turnVersion,
            graph,
          }),
        { code: 'GAME_FINISHED' }
      );

      // Sala continua ativa e participantes preservados
      const roomAfterR1 = await roomStore.getRoomByCode(room.code);
      assert.equal(roomAfterR1?.status, 'in_progress');
      assert.equal(roomAfterR1?.participants.length, 3);

      // Convidado não pode iniciar próxima rodada
      await assert.rejects(
        () =>
          mpStore.startNextRound({
            roomCode: room.code,
            hostPlayerId: p2.player.id,
            generator,
            graph,
          }),
        { code: 'FORBIDDEN_HOST_ONLY' }
      );

      // 5. Tentativas concorrentes de iniciar próxima rodada (apenas 1 deve vencer)
      const [nextA, nextB] = await Promise.allSettled([
        mpStore.startNextRound({
          roomCode: room.code,
          hostPlayerId: p1.player.id,
          generator,
          graph,
        }),
        mpStore.startNextRound({
          roomCode: room.code,
          hostPlayerId: p1.player.id,
          generator,
          graph,
        }),
      ]);
      const succeededNext = [nextA, nextB].filter((r) => r.status === 'fulfilled');
      const rejectedNext = [nextA, nextB].filter((r) => r.status === 'rejected');
      assert.equal(succeededNext.length, 1);
      assert.equal(rejectedNext.length, 1);
      let latestRound = (succeededNext[0] as PromiseFulfilledResult<{ game: typeof r1 }>).value.game;
      assert.equal(latestRound.roundNumber, 2);

      // 6. Joga rodadas até um jogador alcançar 2 vitórias (campeão da série Melhor de 3)
      let finishedSeriesGame = await playRoundToWinner({
        store: mpStore,
        graph,
        gameId: latestRound.id,
      });

      while (finishedSeriesGame.series?.status !== 'finished') {
        const { game: nextRound } = await mpStore.startNextRound({
          roomCode: room.code,
          hostPlayerId: p1.player.id,
          generator,
          graph,
        });
        assert.ok(nextRound.roundNumber <= 4);
        finishedSeriesGame = await playRoundToWinner({
          store: mpStore,
          graph,
          gameId: nextRound.id,
        });
      }

      assert.equal(finishedSeriesGame.series?.status, 'finished');
      assert.ok(finishedSeriesGame.series?.winnerPlayerId);
      const champScore = finishedSeriesGame.series?.scores.find(
        (s) => s.playerId === finishedSeriesGame.series?.winnerPlayerId
      );
      assert.equal(champScore?.wins, 2);
      assert.ok((finishedSeriesGame.series?.rounds.length ?? 0) >= 2);

      // Sala retorna para waiting mantendo os 3 participantes conectados
      const roomAfterSeries = await roomStore.getRoomByCode(room.code);
      assert.equal(roomAfterSeries?.status, 'waiting');
      assert.equal(roomAfterSeries?.participants.length, 3);

      // Não permite nova rodada após série encerrada
      await assert.rejects(
        () =>
          mpStore.startNextRound({
            roomCode: room.code,
            hostPlayerId: p1.player.id,
            generator,
            graph,
          }),
        { code: 'SERIES_ALREADY_FINISHED' }
      );

      // 8. Nova série na mesma sala em formato Melhor de 5
      const { game: newSeriesR1 } = await mpStore.startNewSeries({
        roomCode: room.code,
        hostPlayerId: p1.player.id,
        seriesFormat: 'best_of_5',
        generator,
        graph,
      });
      assert.equal(newSeriesR1.roundNumber, 1);
      assert.equal(newSeriesR1.series?.format, 'best_of_5');
      assert.equal(newSeriesR1.series?.targetWins, 3);
      assert.equal(newSeriesR1.series?.scores.every((s) => s.wins === 0), true);

      // 9. Simula reinicialização do PrismaClient e confirma recuperação
      await prisma1.$disconnect();
      const prisma2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await prisma2.$connect();
      const mpStore2 = new PrismaMultiplayerStore(prisma2);

      try {
        const recovered = await mpStore2.getLatestGameByRoomCode(room.code, p2.player.id);
        assert.ok(recovered);
        assert.equal(recovered.id, newSeriesR1.id);
        assert.equal(recovered.series?.format, 'best_of_5');
        assert.equal(recovered.series?.scores.length, 3);
      } finally {
        await prisma2.room.deleteMany({ where: { code: { in: createdRoomCodes } } });
        await prisma2.player.deleteMany({ where: { id: { in: createdPlayerIds } } });
        await prisma2.$disconnect();
      }
    } catch (err) {
      await prisma1.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma1.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma1.$disconnect().catch(() => {});
      throw err;
    }
  });

  it('deve tratar rodada empatada sem pontuar, suportar até 8 jogadores e manter série ativa', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$connect();
    const playerStore = new PrismaPlayerStore(prisma);
    const roomStore = new PrismaRoomStore(prisma);
    const mpStore = new PrismaMultiplayerStore(prisma);
    const graph = createTestGraph();
    const generator = new ChallengeGenerator(graph);

    const createdRoomCodes: string[] = [];
    const createdPlayerIds: string[] = [];

    try {
      const players = [];
      for (let i = 1; i <= 8; i++) {
        const reg = await playerStore.register({ nickname: `Ser8_P${i}`, avatarId: 'panda' });
        players.push(reg.player);
        createdPlayerIds.push(reg.player.id);
      }

      const room = await roomStore.createRoom({
        playerId: players[0].id,
        visibility: 'private',
        difficulty: 'facil',
        seriesFormat: 'best_of_7',
        maxPlayers: 8,
      });
      createdRoomCodes.push(room.code);

      for (let i = 1; i < 8; i++) {
        await roomStore.joinRoom(players[i].id, room.code);
      }

      const r1 = await mpStore.startGame({
        roomCode: room.code,
        hostPlayerId: players[0].id,
        generator,
        graph,
      });
      assert.equal(r1.participants.length, 8);
      assert.equal(r1.series?.scores.length, 8);
      assert.equal(r1.series?.targetWins, 4);

      // Força limite de saltos = 1 para simular empate sem vencedor deterministicamente
      await prisma.multiplayerGame.update({
        where: { id: r1.id },
        data: { maxJumps: 1 },
      });

      const current1 = (await mpStore.getGameById(r1.id, players[0].id))!;
      const n1 = graph.getNeighbors(current1.startWord).find((w) => w !== current1.targetWord);
      assert.ok(n1, `Deve existir vizinho diferente do alvo para ${current1.startWord}`);
      const m2 = await mpStore.submitMove({
        gameId: r1.id,
        playerId: current1.currentTurnPlayerId,
        word: n1,
        expectedTurnVersion: current1.turnVersion,
        graph,
      });

      assert.equal(m2.outcome, 'no_winner');
      assert.equal(m2.game.status, 'finished');
      assert.equal(m2.game.result, 'no_winner');
      assert.equal(m2.game.series?.status, 'in_progress');
      assert.equal(m2.game.series?.scores.every((s) => s.wins === 0), true);

      // Próxima rodada pode ser iniciada normalmente após empate
      const { game: r2 } = await mpStore.startNextRound({
        roomCode: room.code,
        hostPlayerId: players[0].id,
        generator,
        graph,
      });
      assert.equal(r2.roundNumber, 2);
      assert.equal(r2.series?.status, 'in_progress');
    } finally {
      await prisma.room.deleteMany({ where: { code: { in: createdRoomCodes } } }).catch(() => {});
      await prisma.player.deleteMany({ where: { id: { in: createdPlayerIds } } }).catch(() => {});
      await prisma.$disconnect();
    }
  });
});
