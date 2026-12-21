import type { FastifyReply } from 'fastify';
import {
  ROOM_DISCONNECT_TIMEOUT_MS,
  ROOM_HEARTBEAT_INTERVAL_MS,
  type PublicRoom,
} from './roomTypes.js';
import type { RoomStore } from './roomStore.js';

export type RoomSseEventName =
  | 'room_snapshot'
  | 'player_joined'
  | 'player_left'
  | 'player_disconnected'
  | 'player_reconnected'
  | 'room_updated'
  | 'host_changed'
  | 'room_cancelled';

interface SseClient {
  id: string;
  playerId: string;
  reply: FastifyReply;
  heartbeatTimer: NodeJS.Timeout;
}

export class RoomSseHub {
  private readonly rooms = new Map<string, Set<SseClient>>();
  private readonly disconnectTimers = new Map<string, NodeJS.Timeout>();
  private nextClientId = 1;

  constructor(private readonly disconnectGraceMs = ROOM_DISCONNECT_TIMEOUT_MS) {}

  private writeSseEvent(reply: FastifyReply, event: RoomSseEventName, data: unknown): void {
    if (reply.raw.writableEnded || reply.raw.destroyed) return;
    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  subscribe(params: {
    room: PublicRoom;
    playerId: string;
    reply: FastifyReply;
    roomStore: RoomStore;
    corsOrigin?: string;
  }): void {
    const { room, playerId, reply, roomStore, corsOrigin } = params;
    const code = room.code;

    // Cancela qualquer timer pendente de desconexão para este jogador nesta sala
    const timerKey = `${code}:${playerId}`;
    const pendingTimer = this.disconnectTimers.get(timerKey);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(timerKey);
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(corsOrigin
        ? {
            'Access-Control-Allow-Origin': corsOrigin,
            'Access-Control-Allow-Credentials': 'true',
          }
        : {}),
    });

    let clients = this.rooms.get(code);
    if (!clients) {
      clients = new Set();
      this.rooms.set(code, clients);
    }

    const clientId = String(this.nextClientId++);
    const heartbeatTimer = setInterval(() => {
      if (!reply.raw.writableEnded && !reply.raw.destroyed) {
        reply.raw.write(': heartbeat\n\n');
      }
    }, ROOM_HEARTBEAT_INTERVAL_MS);

    const client: SseClient = { id: clientId, playerId, reply, heartbeatTimer };
    clients.add(client);

    // Envia snapshot inicial apenas para o cliente recém-conectado
    this.writeSseEvent(reply, 'room_snapshot', { room });

    // Marca como conectado se estava desconectado
    void roomStore.setParticipantConnection(playerId, code, 'connected').then((res) => {
      if (res && res.changed) {
        this.broadcast(code, 'player_reconnected', { playerId, room: res.room });
      }
    });

    let closed = false;
    const handleClose = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatTimer);
      const roomClients = this.rooms.get(code);
      if (roomClients) {
        roomClients.delete(client);
        if (roomClients.size === 0) {
          this.rooms.delete(code);
        }
      }

      // Se o mesmo jogador ainda possui outra aba conectada na sala, não marca desconectado
      const stillConnected = Array.from(this.rooms.get(code) ?? []).some(
        (c) => c.playerId === playerId
      );
      if (stillConnected) return;

      const timer = setTimeout(() => {
        this.disconnectTimers.delete(timerKey);
        const reconnected = Array.from(this.rooms.get(code) ?? []).some(
          (c) => c.playerId === playerId
        );
        if (reconnected) return;

        void roomStore.setParticipantConnection(playerId, code, 'disconnected').then((res) => {
          if (res && res.changed) {
            this.broadcast(code, 'player_disconnected', { playerId, room: res.room });
          }
        });
      }, this.disconnectGraceMs);

      this.disconnectTimers.set(timerKey, timer);
    };

    reply.raw.once('close', handleClose);
    reply.raw.socket?.once('close', handleClose);
  }

  broadcast(roomCode: string, event: RoomSseEventName, payload: unknown): void {
    const clients = this.rooms.get(roomCode);
    if (!clients) return;
    for (const client of clients) {
      this.writeSseEvent(client.reply, event, payload);
    }
  }

  closeRoomStreams(roomCode: string): void {
    const clients = this.rooms.get(roomCode);
    if (!clients) return;
    for (const client of clients) {
      clearInterval(client.heartbeatTimer);
      if (!client.reply.raw.writableEnded && !client.reply.raw.destroyed) {
        client.reply.raw.end();
      }
    }
    this.rooms.delete(roomCode);

    for (const [key, timer] of this.disconnectTimers.entries()) {
      if (key.startsWith(`${roomCode}:`)) {
        clearTimeout(timer);
        this.disconnectTimers.delete(key);
      }
    }
  }

  closeAll(): void {
    for (const code of Array.from(this.rooms.keys())) {
      this.closeRoomStreams(code);
    }
  }
}
