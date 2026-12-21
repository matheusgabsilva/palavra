import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  GAME_HEARTBEAT_INTERVAL_MS,
  TURN_DISCONNECT_TIMEOUT_MS,
  type PublicMultiplayerGame,
} from './multiplayerTypes.js';
import type { MultiplayerStore } from './multiplayerStore.js';

export type MultiplayerSseEventName =
  | 'game_snapshot'
  | 'game_started'
  | 'round_started'
  | 'series_started'
  | 'series_finished'
  | 'turn_changed'
  | 'move_submitted'
  | 'move_rejected'
  | 'game_won'
  | 'game_finished'
  | 'player_disconnected'
  | 'player_reconnected';

interface GameSseClient {
  id: string;
  playerId: string;
  reply: FastifyReply;
  heartbeatTimer: NodeJS.Timeout;
}

export class MultiplayerSseHub {
  private readonly games = new Map<string, Set<GameSseClient>>();
  private readonly turnTimers = new Map<string, NodeJS.Timeout>();
  private nextClientId = 1;

  constructor(private readonly turnDisconnectTimeoutMs = TURN_DISCONNECT_TIMEOUT_MS) {}

  private writeSseEvent(reply: FastifyReply, event: MultiplayerSseEventName, data: unknown): void {
    if (reply.raw.writableEnded || reply.raw.destroyed) return;
    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  subscribe(params: {
    game: PublicMultiplayerGame;
    playerId: string;
    request?: FastifyRequest;
    reply: FastifyReply;
    store: MultiplayerStore;
    corsOrigin?: string;
  }): void {
    const { game, playerId, request, reply, store, corsOrigin } = params;
    const gameId = game.id;

    // Cancela timeout de turno se o jogador da vez reconectou
    if (game.currentTurnPlayerId === playerId) {
      this.clearTurnTimer(gameId);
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

    let clients = this.games.get(gameId);
    if (!clients) {
      clients = new Set();
      this.games.set(gameId, clients);
    }

    const heartbeatTimer = setInterval(() => {
      if (!reply.raw.writableEnded && !reply.raw.destroyed) {
        reply.raw.write(': heartbeat\n\n');
      }
    }, GAME_HEARTBEAT_INTERVAL_MS);

    const client: GameSseClient = {
      id: String(this.nextClientId++),
      playerId,
      reply,
      heartbeatTimer,
    };
    clients.add(client);

    this.writeSseEvent(reply, 'game_snapshot', { game });

    void store.syncConnectionState(gameId, playerId, 'connected').then((res) => {
      if (!res) return;
      if (res.changed) {
        this.broadcast(gameId, 'player_reconnected', { playerId, game: res.game });
      }
      if (res.pausedOrResumed && res.game.status === 'active') {
        const turnPlayer = res.game.participants.find(
          (p) => p.playerId === res.game.currentTurnPlayerId
        );
        if (turnPlayer && turnPlayer.status === 'disconnected') {
          this.scheduleTurnTimeout(
            store,
            gameId,
            res.game.currentTurnPlayerId,
            res.game.turnVersion,
            this.turnDisconnectTimeoutMs
          );
        }
      }
    });

    let closed = false;
    const handleClose = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatTimer);
      const gameClients = this.games.get(gameId);
      if (gameClients) {
        gameClients.delete(client);
        if (gameClients.size === 0) {
          this.games.delete(gameId);
        }
      }

      const stillConnected = Array.from(this.games.get(gameId) ?? []).some(
        (c) => c.playerId === playerId
      );
      if (stillConnected) return;

      void store.syncConnectionState(gameId, playerId, 'disconnected').then((res) => {
        if (!res) return;
        if (res.changed) {
          this.broadcast(gameId, 'player_disconnected', { playerId, game: res.game });
        }
        if (res.game.status === 'paused') {
          this.clearTurnTimer(gameId);
          return;
        }
        if (
          res.game.status === 'active' &&
          res.game.currentTurnPlayerId === playerId
        ) {
          this.scheduleTurnTimeout(
            store,
            gameId,
            playerId,
            res.game.turnVersion,
            this.turnDisconnectTimeoutMs
          );
        }
      });
    };

    reply.raw.once('close', handleClose);
    reply.raw.socket?.once('close', handleClose);
    request?.raw.once('close', handleClose);
    request?.raw.once('aborted', handleClose);
  }

  scheduleTurnTimeout(
    store: MultiplayerStore,
    gameId: string,
    disconnectedPlayerId: string,
    expectedTurnVersion: number,
    delayMs = this.turnDisconnectTimeoutMs
  ): void {
    this.clearTurnTimer(gameId);
    const timer = setTimeout(() => {
      this.turnTimers.delete(gameId);
      void store
        .advanceTurnOnTimeout(gameId, disconnectedPlayerId, expectedTurnVersion)
        .then((updated) => {
          if (updated) {
            this.broadcast(gameId, 'turn_changed', {
              reason: 'disconnect_timeout',
              game: updated,
            });
          }
        });
    }, Math.max(0, delayMs));
    this.turnTimers.set(gameId, timer);
  }

  clearTurnTimer(gameId: string): void {
    const existing = this.turnTimers.get(gameId);
    if (existing) {
      clearTimeout(existing);
      this.turnTimers.delete(gameId);
    }
  }

  async recoverActiveTimers(store: MultiplayerStore): Promise<number> {
    const items = await store.listActiveGamesWithDisconnectedTurn();
    const now = Date.now();
    for (const item of items) {
      const elapsed = now - item.turnStartedAt.getTime();
      const remaining = Math.max(0, this.turnDisconnectTimeoutMs - elapsed);
      this.scheduleTurnTimeout(
        store,
        item.gameId,
        item.currentTurnPlayerId,
        item.turnVersion,
        remaining
      );
    }
    return items.length;
  }

  broadcast(gameId: string, event: MultiplayerSseEventName, payload: unknown): void {
    const clients = this.games.get(gameId);
    if (!clients) return;
    for (const client of clients) {
      this.writeSseEvent(client.reply, event, payload);
    }
  }

  sendToPlayer(
    gameId: string,
    playerId: string,
    event: MultiplayerSseEventName,
    payload: unknown
  ): void {
    const clients = this.games.get(gameId);
    if (!clients) return;
    for (const client of clients) {
      if (client.playerId === playerId) {
        this.writeSseEvent(client.reply, event, payload);
      }
    }
  }

  closeGameStreams(gameId: string): void {
    this.clearTurnTimer(gameId);
    const clients = this.games.get(gameId);
    if (!clients) return;
    for (const client of clients) {
      clearInterval(client.heartbeatTimer);
      if (!client.reply.raw.writableEnded && !client.reply.raw.destroyed) {
        client.reply.raw.end();
      }
    }
    this.games.delete(gameId);
  }

  closeAll(): void {
    for (const gameId of Array.from(this.games.keys())) {
      this.closeGameStreams(gameId);
    }
    for (const timer of this.turnTimers.values()) {
      clearTimeout(timer);
    }
    this.turnTimers.clear();
  }
}
