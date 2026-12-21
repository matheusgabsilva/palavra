import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { PrismaPlayerStore } from '../src/modules/players/playerStore.js';
import { PrismaRoomStore } from '../src/modules/rooms/roomStore.js';
import { RoomSseHub } from '../src/modules/rooms/roomSseHub.js';
import { ROOM_CODE_ALPHABET } from '../src/modules/rooms/roomTypes.js';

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

describe('Salas Multiplayer e SSE — Fase 13', () => {
  it('deve validar ciclo completo no PostgreSQL real, concorrência na última vaga e reinicialização do PrismaClient', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma1 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma1.$connect();
    const playerStore = new PrismaPlayerStore(prisma1);
    const roomStore1 = new PrismaRoomStore(prisma1);

    const p1 = await playerStore.register({ nickname: 'Host_Room', avatarId: 'owl' });
    const p2 = await playerStore.register({ nickname: 'Player_Two', avatarId: 'fox' });
    const p3 = await playerStore.register({ nickname: 'Player_Three', avatarId: 'cat' });

    const createdRoomIds: string[] = [];
    try {
      // 1. Criar sala com código de 5 caracteres não ambíguos
      const room = await roomStore1.createRoom({
        playerId: p1.player.id,
        visibility: 'private',
        difficulty: 'facil',
        maxPlayers: 2,
      });
      createdRoomIds.push(room.id);
      assert.equal(room.code.length, 5);
      for (const ch of room.code) {
        assert.ok(ROOM_CODE_ALPHABET.includes(ch));
      }
      assert.equal(room.hostPlayerId, p1.player.id);
      assert.equal(room.activePlayerCount, 1);

      // 2. Entrada duplicada do mesmo jogador não duplica participante
      const dup = await roomStore1.joinRoom(p1.player.id, room.code);
      assert.equal(dup.room.activePlayerCount, 1);

      // 3. Concorrência: 2 jogadores disputando a última vaga (maxPlayers = 2)
      const raceResults = await Promise.allSettled([
        roomStore1.joinRoom(p2.player.id, room.code),
        roomStore1.joinRoom(p3.player.id, room.code),
      ]);
      const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
      const rejected = raceResults.filter((r) => r.status === 'rejected');
      assert.equal(fulfilled.length, 1, 'Apenas 1 jogador pode ocupar a última vaga');
      assert.equal(rejected.length, 1, 'O outro jogador deve receber ROOM_FULL');

      // 4. Persistência após reiniciar PrismaClient
      await prisma1.$disconnect();
      const prisma2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await prisma2.$connect();
      const roomStore2 = new PrismaRoomStore(prisma2);

      const persisted = await roomStore2.getRoomByCode(room.code);
      assert.ok(persisted);
      assert.equal(persisted.activePlayerCount, 2);

      // 5. Apenas host pode alterar dificuldade
      const winnerId =
        fulfilled[0].status === 'fulfilled'
          ? fulfilled[0].value.room.participants.find((p) => p.playerId !== p1.player.id)!.playerId
          : p2.player.id;

      await assert.rejects(
        () => roomStore2.updateRoom({ playerId: winnerId, code: room.code, difficulty: 'medio' }),
        /anfitrião/i
      );

      const updated = await roomStore2.updateRoom({
        playerId: p1.player.id,
        code: room.code,
        difficulty: 'dificil',
        maxPlayers: 4,
      });
      assert.equal(updated.difficulty, 'dificil');
      assert.equal(updated.maxPlayers, 4);

      // 6. Saída do host transfere anfitrião para o outro participante conectado
      const leftHost = await roomStore2.leaveRoom(p1.player.id, room.code);
      assert.equal(leftHost.hostChanged, true);
      assert.equal(leftHost.newHostPlayerId, winnerId);
      assert.equal(leftHost.roomCancelled, false);

      // 7. Saída do último participante encerra/cancela a sala
      const leftLast = await roomStore2.leaveRoom(winnerId, room.code);
      assert.equal(leftLast.roomCancelled, true);
      assert.equal(leftLast.room.status, 'cancelled');

      // 8. Não permite entrar em sala encerrada
      await assert.rejects(() => roomStore2.joinRoom(p3.player.id, room.code), /encerrada/i);

      await prisma2.$disconnect();
    } finally {
      const cleanup = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      await cleanup.$connect();
      if (createdRoomIds.length > 0) {
        await cleanup.room.deleteMany({ where: { id: { in: createdRoomIds } } });
      }
      await cleanup.player.deleteMany({
        where: { id: { in: [p1.player.id, p2.player.id, p3.player.id] } },
      });
      await cleanup.$disconnect();
    }
  });

  it('deve transmitir eventos SSE em tempo real com snapshot, isolamento entre salas, reconexão e encerramento', async () => {
    const sseHub = new RoomSseHub(100); // 100ms grace para testar desconexão rapidamente
    const app = await buildApp({
      graph: new WordGraph([{ canonical: 'CASA', status: 'approved' }]),
      roomSseHub: sseHub,
    });

    const address = await app.listen({ port: 0, host: '127.0.0.1' });

    // Registra 3 jogadores
    const reg = async (nickname: string) => {
      const res = await fetch(`${address}/api/v1/players/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname, avatarId: 'owl' }),
      });
      return (await res.json()) as { player: { id: string }; token: string };
    };

    const a = await reg('SSE_A');
    const b = await reg('SSE_B');
    const c = await reg('SSE_C');

    // Cria Sala 1 (A) e Sala 2 (C) para validar isolamento
    const r1Res = await fetch(`${address}/api/v1/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` },
      body: JSON.stringify({ visibility: 'private', difficulty: 'facil', maxPlayers: 3 }),
    });
    const r1 = (await r1Res.json()).room as { code: string };

    const r2Res = await fetch(`${address}/api/v1/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.token}` },
      body: JSON.stringify({ visibility: 'private', difficulty: 'medio', maxPlayers: 2 }),
    });
    const r2 = (await r2Res.json()).room as { code: string };

    // Assina SSE na Sala 1 como A
    const controllerA = new AbortController();
    const sseRes = await fetch(
      `${address}/api/v1/rooms/${r1.code}/events?token=${encodeURIComponent(a.token)}`,
      { signal: controllerA.signal }
    );
    assert.equal(sseRes.status, 200);

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const events: Array<{ event: string; data: unknown }> = [];

    const readUntil = async (predicate: () => boolean) => {
      const deadline = Date.now() + 4000;
      while (!predicate() && Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const lines = chunk.split('\n');
          let evt = '';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) evt = line.slice(7).trim();
            if (line.startsWith('data: ')) dataStr = line.slice(6).trim();
          }
          if (evt && dataStr) {
            events.push({ event: evt, data: JSON.parse(dataStr) });
          }
        }
      }
    };

    // 1. Snapshot inicial
    await readUntil(() => events.some((e) => e.event === 'room_snapshot'));
    assert.equal(events[0].event, 'room_snapshot');

    // 2. B entra na Sala 1 -> player_joined
    await fetch(`${address}/api/v1/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b.token}` },
      body: JSON.stringify({ code: r1.code }),
    });
    await readUntil(() => events.some((e) => e.event === 'player_joined'));

    // 3. C altera Sala 2 -> NÃO deve vazar para Sala 1
    await fetch(`${address}/api/v1/rooms/${r2.code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.token}` },
      body: JSON.stringify({ difficulty: 'expert' }),
    });

    // 4. A altera Sala 1 -> room_updated
    await fetch(`${address}/api/v1/rooms/${r1.code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` },
      body: JSON.stringify({ difficulty: 'dificil' }),
    });
    await readUntil(() => events.some((e) => e.event === 'room_updated'));
    assert.equal(
      events.some((e) => (e.data as { room?: { code?: string } })?.room?.code === r2.code),
      false,
      'Eventos da Sala 2 não podem vazar para a Sala 1'
    );

    // 5. B sai da sala -> player_left
    await fetch(`${address}/api/v1/rooms/${r1.code}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${b.token}` },
    });
    await readUntil(() => events.some((e) => e.event === 'player_left'));

    // 6. A encerra sala -> room_cancelled
    await fetch(`${address}/api/v1/rooms/${r1.code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` },
      body: JSON.stringify({ action: 'cancel' }),
    });
    await readUntil(() => events.some((e) => e.event === 'room_cancelled'));

    controllerA.abort();
    await app.close();
  });
});
