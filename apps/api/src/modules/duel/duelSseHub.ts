import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ChallengeGenerator, WordGraph } from '@chegar/game-engine';
import type { RoomStore } from '../rooms/roomStore.js';
import type { RoomSseHub } from '../rooms/roomSseHub.js';
import type { PrismaDuelStore } from './duelStore.js';
import type { PublicDuelMatch } from './duelTypes.js';

export const DUEL_HEARTBEAT_INTERVAL_MS = 15_000;
export const DEFAULT_DUEL_NEXT_ROUND_DELAY_MS = 3_500;

export type DuelSseEventName =
  | 'duel_snapshot'
  | 'duel_started'
  | 'duel_player_solved'
  | 'duel_round_finished'
  | 'duel_round_started'
  | 'duel_finished'
  | 'player_disconnected'
  | 'player_reconnected';

interface DuelSseClient {
  id: string;
  playerId: string;
  reply: FastifyReply;
  heartbeatTimer: NodeJS.Timeout;
}

export class DuelSseHub {
  private readonly duels = new Map<string, Set<DuelSseClient>>();
  private readonly roundTimers = new Map<string, NodeJS.Timeout>();
  private readonly nextRoundTimers = new Map<string, NodeJS.Timeout>();
  private nextClientId = 1;

  constructor(
    private readonly nextRoundDelayMs = DEFAULT_DUEL_NEXT_ROUND_DELAY_MS,
    private readonly roundDurationSeconds?: number
  ) {}

  private writeSseEvent(reply: FastifyReply, event: DuelSseEventName, data: unknown): void {
    if (reply.raw.writableEnded || reply.raw.destroyed) return;
    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  subscribe(params: {
    duel: PublicDuelMatch;
    playerId: string;
    request?: FastifyRequest;
    reply: FastifyReply;
    store: PrismaDuelStore;
    corsOrigin?: string;
  }): void {
    const { duel, playerId, request, reply, store, corsOrigin } = params;
    const duelId = duel.id;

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

    let clients = this.duels.get(duelId);
    if (!clients) {
      clients = new Set();
      this.duels.set(duelId, clients);
    }

    const heartbeatTimer = setInterval(() => {
      if (!reply.raw.writableEnded && !reply.raw.destroyed) {
        reply.raw.write(': heartbeat\n\n');
      }
    }, DUEL_HEARTBEAT_INTERVAL_MS);

    const client: DuelSseClient = {
      id: String(this.nextClientId++),
      playerId,
      reply,
      heartbeatTimer,
    };
    clients.add(client);

    this.writeSseEvent(reply, 'duel_snapshot', { duel });

    void store.syncPlayerConnection(duelId, playerId, 'connected').then((changed) => {
      if (changed) {
        void this.broadcastPersonalized(duelId, 'player_reconnected', store, { playerId });
      }
    });

    let closed = false;
    const handleClose = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatTimer);
      const duelClients = this.duels.get(duelId);
      if (duelClients) {
        duelClients.delete(client);
        if (duelClients.size === 0) {
          this.duels.delete(duelId);
        }
      }

      const stillConnected = Array.from(this.duels.get(duelId) ?? []).some(
        (c) => c.playerId === playerId
      );
      if (stillConnected) return;

      void store.syncPlayerConnection(duelId, playerId, 'disconnected').then((changed) => {
        if (changed) {
          void this.broadcastPersonalized(duelId, 'player_disconnected', store, { playerId });
        }
      });
    };

    reply.raw.once('close', handleClose);
    reply.raw.socket?.once('close', handleClose);
    request?.raw.once('close', handleClose);
    request?.raw.once('aborted', handleClose);
  }

  async broadcastPersonalized(
    channelDuelId: string,
    event: DuelSseEventName,
    store: PrismaDuelStore,
    extraPayload: Record<string, unknown> = {},
    sourceDuelId = channelDuelId
  ): Promise<void> {
    const clients = this.duels.get(channelDuelId);
    if (!clients || clients.size === 0) return;

    const byPlayer = new Map<string, DuelSseClient[]>();
    for (const c of clients) {
      const list = byPlayer.get(c.playerId) ?? [];
      list.push(c);
      byPlayer.set(c.playerId, list);
    }

    await Promise.all(
      Array.from(byPlayer.entries()).map(async ([playerId, playerClients]) => {
        try {
          const duel = await store.getDuelForPlayer(sourceDuelId, playerId);
          if (!duel) return;
          for (const client of playerClients) {
            this.writeSseEvent(client.reply, event, { ...extraPayload, duel });
          }
        } catch {
          // Ignora cliente que não pertence mais ao duelo
        }
      })
    );
  }

  clearRoundTimer(duelId: string): void {
    const t = this.roundTimers.get(duelId);
    if (t) {
      clearTimeout(t);
      this.roundTimers.delete(duelId);
    }
  }

  clearNextRoundTimer(duelId: string): void {
    const t = this.nextRoundTimers.get(duelId);
    if (t) {
      clearTimeout(t);
      this.nextRoundTimers.delete(duelId);
    }
  }

  scheduleRoundTimer(params: {
    duelId: string;
    roundId: string;
    endsAt: Date;
    store: PrismaDuelStore;
    generator: ChallengeGenerator;
    graph: WordGraph;
    roomStore?: RoomStore;
    roomSseHub?: RoomSseHub;
    roomCode?: string;
  }): void {
    this.clearRoundTimer(params.duelId);
    const delayMs = Math.max(0, params.endsAt.getTime() - Date.now());

    const timer = setTimeout(() => {
      this.roundTimers.delete(params.duelId);
      void params.store.finalizeExpiredRound(params.roundId).then(async (res) => {
        if (!res) return;
        if (res.duelFinished) {
          await this.broadcastPersonalized(params.duelId, 'duel_finished', params.store);
          if (params.roomStore && params.roomSseHub && params.roomCode) {
            const room = await params.roomStore.getRoomByCode(params.roomCode);
            if (room) {
              params.roomSseHub.broadcast(params.roomCode, 'room_updated', {
                room,
                event: 'duel_finished',
              });
            }
          }
        } else {
          await this.broadcastPersonalized(params.duelId, 'duel_round_finished', params.store);
          this.scheduleNextRound({
            duelId: params.duelId,
            store: params.store,
            generator: params.generator,
            graph: params.graph,
            roomStore: params.roomStore,
            roomSseHub: params.roomSseHub,
            roomCode: params.roomCode,
          });
        }
      });
    }, delayMs);

    this.roundTimers.set(params.duelId, timer);
  }

  scheduleNextRound(params: {
    duelId: string;
    store: PrismaDuelStore;
    generator: ChallengeGenerator;
    graph: WordGraph;
    roomStore?: RoomStore;
    roomSseHub?: RoomSseHub;
    roomCode?: string;
  }): void {
    this.clearNextRoundTimer(params.duelId);
    const timer = setTimeout(() => {
      this.nextRoundTimers.delete(params.duelId);
      void params.store
        .createNextRound({
          duelId: params.duelId,
          generator: params.generator,
          graph: params.graph,
          roundDurationSeconds: this.roundDurationSeconds,
        })
        .then(async (created) => {
          if (!created) return;
          await this.broadcastPersonalized(created.duelId, 'duel_round_started', params.store);
          this.scheduleRoundTimer({
            duelId: created.duelId,
            roundId: created.roundId,
            endsAt: created.endsAt,
            store: params.store,
            generator: params.generator,
            graph: params.graph,
            roomStore: params.roomStore,
            roomSseHub: params.roomSseHub,
            roomCode: params.roomCode,
          });
        });
    }, Math.max(0, this.nextRoundDelayMs));

    this.nextRoundTimers.set(params.duelId, timer);
  }

  async recoverActiveTimers(params: {
    store: PrismaDuelStore;
    generator: ChallengeGenerator;
    graph: WordGraph;
    roomStore?: RoomStore;
    roomSseHub?: RoomSseHub;
  }): Promise<number> {
    const activeRounds = await params.store.listActiveRoundsForRecovery();
    for (const r of activeRounds) {
      this.scheduleRoundTimer({
        duelId: r.duelId,
        roundId: r.roundId,
        endsAt: r.endsAt,
        store: params.store,
        generator: params.generator,
        graph: params.graph,
        roomStore: params.roomStore,
        roomSseHub: params.roomSseHub,
      });
    }

    const pendingNext = await params.store.listPendingNextRoundsForRecovery();
    for (const p of pendingNext) {
      this.scheduleNextRound({
        duelId: p.duelId,
        store: params.store,
        generator: params.generator,
        graph: params.graph,
        roomStore: params.roomStore,
        roomSseHub: params.roomSseHub,
      });
    }

    return activeRounds.length + pendingNext.length;
  }

  closeAll(): void {
    for (const clients of this.duels.values()) {
      for (const c of clients) {
        clearInterval(c.heartbeatTimer);
        if (!c.reply.raw.writableEnded && !c.reply.raw.destroyed) {
          c.reply.raw.end();
        }
      }
    }
    this.duels.clear();
    for (const t of this.roundTimers.values()) clearTimeout(t);
    this.roundTimers.clear();
    for (const t of this.nextRoundTimers.values()) clearTimeout(t);
    this.nextRoundTimers.clear();
  }
}
