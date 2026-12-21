import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  DUEL_TARGET_MODES,
  isValidDuelTargetMode,
  type DifficultyId,
  type DuelTargetMode,
} from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import {
  generateRoomCode,
  ROOM_TTL_MS,
  RoomDomainError,
  SERIES_FORMAT_TARGET_WINS,
  type PublicRoom,
  type PublicRoomParticipant,
  type RoomPlayerRole,
  type RoomPlayerStatus,
  type RoomStatus,
  type RoomVisibility,
  type SeriesFormat,
} from './roomTypes.js';

export interface CreateRoomInput {
  playerId: string;
  visibility: RoomVisibility;
  difficulty: DifficultyId;
  seriesFormat?: SeriesFormat;
  duelMode?: DuelTargetMode;
  maxPlayers: number;
}

export interface JoinRoomResult {
  room: PublicRoom;
  eventType: 'player_joined' | 'player_reconnected' | 'none';
}

export interface LeaveRoomResult {
  room: PublicRoom;
  hostChanged: boolean;
  newHostPlayerId?: string;
  roomCancelled: boolean;
}

export interface UpdateRoomInput {
  playerId: string;
  code: string;
  difficulty?: DifficultyId;
  seriesFormat?: SeriesFormat;
  duelMode?: DuelTargetMode;
  maxPlayers?: number;
  action?: 'start_preparing' | 'cancel';
}

export interface RoomStore {
  createRoom(input: CreateRoomInput): Promise<PublicRoom>;
  getRoomByCode(code: string): Promise<PublicRoom | null>;
  joinRoom(playerId: string, code: string): Promise<JoinRoomResult>;
  leaveRoom(playerId: string, code: string): Promise<LeaveRoomResult>;
  updateRoom(input: UpdateRoomInput): Promise<PublicRoom>;
  setParticipantConnection(
    playerId: string,
    code: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ room: PublicRoom; changed: boolean } | null>;
}

function buildPublicRoom(params: {
  id: string;
  code: string;
  hostPlayerId: string;
  status: string;
  visibility: string;
  difficulty: string;
  seriesFormat?: string;
  duelMode?: string;
  duelTargetScore?: number;
  maxPlayers: number;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  players: Array<{
    playerId: string;
    role: string;
    status: string;
    joinedAt: Date;
    lastSeenAt: Date;
    player: { nickname: string; avatarId: string };
  }>;
}): PublicRoom {
  const activeParticipants: PublicRoomParticipant[] = params.players
    .filter((p) => p.status !== 'left')
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())
    .map((p) => ({
      playerId: p.playerId,
      nickname: p.player.nickname,
      avatarId: p.player.avatarId as PlayerAvatarId,
      role: p.role as RoomPlayerRole,
      status: p.status as RoomPlayerStatus,
      joinedAt: p.joinedAt.toISOString(),
      lastSeenAt: p.lastSeenAt.toISOString(),
    }));

  const activePlayerCount = activeParticipants.length;
  const seriesFormat: SeriesFormat =
    params.seriesFormat === 'best_of_5' || params.seriesFormat === 'best_of_7'
      ? params.seriesFormat
      : 'best_of_3';
  const duelMode: DuelTargetMode = isValidDuelTargetMode(params.duelMode)
    ? params.duelMode
    : 'classic';
  const duelTargetScore =
    typeof params.duelTargetScore === 'number'
      ? params.duelTargetScore
      : DUEL_TARGET_MODES[duelMode].targetScore;

  return {
    id: params.id,
    code: params.code,
    hostPlayerId: params.hostPlayerId,
    status: params.status as RoomStatus,
    visibility: params.visibility as RoomVisibility,
    difficulty: params.difficulty as DifficultyId,
    seriesFormat,
    targetWins: SERIES_FORMAT_TARGET_WINS[seriesFormat],
    duelMode,
    duelTargetScore,
    maxPlayers: params.maxPlayers,
    activePlayerCount,
    availableSlots: Math.max(0, params.maxPlayers - activePlayerCount),
    createdAt: params.createdAt.toISOString(),
    updatedAt: params.updatedAt.toISOString(),
    expiresAt: params.expiresAt.toISOString(),
    participants: activeParticipants,
  };
}

export class InMemoryRoomStore implements RoomStore {
  private readonly roomsByCode = new Map<
    string,
    {
      id: string;
      code: string;
      hostPlayerId: string;
      status: RoomStatus;
      visibility: RoomVisibility;
      difficulty: DifficultyId;
      seriesFormat: SeriesFormat;
      duelMode: DuelTargetMode;
      duelTargetScore: number;
      maxPlayers: number;
      createdAt: Date;
      updatedAt: Date;
      expiresAt: Date;
      players: Map<
        string,
        {
          playerId: string;
          role: RoomPlayerRole;
          status: RoomPlayerStatus;
          joinedAt: Date;
          lastSeenAt: Date;
        }
      >;
    }
  >();

  constructor(
    private readonly playerLookup: (
      playerId: string
    ) => Promise<{ nickname: string; avatarId: PlayerAvatarId } | null>
  ) {}

  private async toPublic(room: NonNullable<ReturnType<typeof this.roomsByCode.get>>): Promise<PublicRoom> {
    const rows = [];
    for (const p of room.players.values()) {
      const profile = await this.playerLookup(p.playerId);
      rows.push({
        ...p,
        player: profile ?? { nickname: 'Jogador', avatarId: 'owl' },
      });
    }
    return buildPublicRoom({ ...room, players: rows });
  }

  async createRoom(input: CreateRoomInput): Promise<PublicRoom> {
    let code = '';
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateRoomCode();
      if (!this.roomsByCode.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new RoomDomainError('CODE_GENERATION_FAILED', 500, 'Não foi possível gerar código único.');
    }

    const now = new Date();
    const duelMode: DuelTargetMode = input.duelMode ?? 'classic';
    const room = {
      id: crypto.randomUUID(),
      code,
      hostPlayerId: input.playerId,
      status: 'waiting' as RoomStatus,
      visibility: input.visibility,
      difficulty: input.difficulty,
      seriesFormat: input.seriesFormat ?? 'best_of_3',
      duelMode,
      duelTargetScore: DUEL_TARGET_MODES[duelMode].targetScore,
      maxPlayers: input.maxPlayers,
      createdAt: now,
      updatedAt: now,
      expiresAt: new Date(now.getTime() + ROOM_TTL_MS),
      players: new Map([
        [
          input.playerId,
          {
            playerId: input.playerId,
            role: 'host' as RoomPlayerRole,
            status: 'connected' as RoomPlayerStatus,
            joinedAt: now,
            lastSeenAt: now,
          },
        ],
      ]),
    };

    this.roomsByCode.set(code, room);
    return this.toPublic(room);
  }

  async getRoomByCode(code: string): Promise<PublicRoom | null> {
    const room = this.roomsByCode.get(code);
    if (!room) return null;
    return this.toPublic(room);
  }

  async joinRoom(playerId: string, code: string): Promise<JoinRoomResult> {
    const room = this.roomsByCode.get(code);
    if (!room) {
      throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
    }
    if (room.status === 'cancelled' || room.status === 'finished') {
      throw new RoomDomainError('ROOM_CLOSED', 409, 'Esta sala já foi encerrada.');
    }
    if (room.status !== 'waiting') {
      throw new RoomDomainError('ROOM_ALREADY_STARTED', 409, 'A sala não está mais aceitando entradas.');
    }

    const now = new Date();
    const existing = room.players.get(playerId);
    const activeCount = Array.from(room.players.values()).filter((p) => p.status !== 'left').length;

    if (existing && existing.status !== 'left') {
      const wasDisconnected = existing.status === 'disconnected';
      existing.status = 'connected';
      existing.lastSeenAt = now;
      room.updatedAt = now;
      return {
        room: await this.toPublic(room),
        eventType: wasDisconnected ? 'player_reconnected' : 'none',
      };
    }

    if (activeCount >= room.maxPlayers) {
      throw new RoomDomainError('ROOM_FULL', 409, 'A sala atingiu o limite máximo de participantes.');
    }

    room.players.set(playerId, {
      playerId,
      role: 'player',
      status: 'connected',
      joinedAt: now,
      lastSeenAt: now,
    });
    room.updatedAt = now;

    return {
      room: await this.toPublic(room),
      eventType: 'player_joined',
    };
  }

  async leaveRoom(playerId: string, code: string): Promise<LeaveRoomResult> {
    const room = this.roomsByCode.get(code);
    if (!room) {
      throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
    }
    const participant = room.players.get(playerId);
    if (!participant || participant.status === 'left') {
      throw new RoomDomainError('NOT_A_PARTICIPANT', 404, 'Você não faz parte desta sala.');
    }

    const now = new Date();
    participant.status = 'left';
    participant.lastSeenAt = now;
    room.updatedAt = now;

    let hostChanged = false;
    let newHostPlayerId: string | undefined;
    let roomCancelled = false;

    if (room.hostPlayerId === playerId) {
      const remaining = Array.from(room.players.values())
        .filter((p) => p.status !== 'left' && p.playerId !== playerId)
        .sort((a, b) => {
          if (a.status === 'connected' && b.status !== 'connected') return -1;
          if (a.status !== 'connected' && b.status === 'connected') return 1;
          return a.joinedAt.getTime() - b.joinedAt.getTime();
        });

      if (remaining.length > 0) {
        const nextHost = remaining[0];
        participant.role = 'player';
        nextHost.role = 'host';
        room.hostPlayerId = nextHost.playerId;
        hostChanged = true;
        newHostPlayerId = nextHost.playerId;
      } else {
        room.status = 'cancelled';
        roomCancelled = true;
      }
    }

    return {
      room: await this.toPublic(room),
      hostChanged,
      newHostPlayerId,
      roomCancelled,
    };
  }

  async updateRoom(input: UpdateRoomInput): Promise<PublicRoom> {
    const room = this.roomsByCode.get(input.code);
    if (!room) {
      throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
    }
    if (room.hostPlayerId !== input.playerId) {
      throw new RoomDomainError('FORBIDDEN_HOST_ONLY', 403, 'Apenas o anfitrião pode alterar a sala.');
    }
    if (room.status !== 'waiting') {
      throw new RoomDomainError('ROOM_NOT_WAITING', 409, 'A sala não está mais em espera.');
    }

    const activeCount = Array.from(room.players.values()).filter((p) => p.status !== 'left').length;
    if (input.maxPlayers !== undefined && input.maxPlayers < activeCount) {
      throw new RoomDomainError(
        'CAPACITY_BELOW_ACTIVE',
        400,
        `O limite não pode ser menor que os ${activeCount} participantes atuais.`
      );
    }

    if (input.difficulty !== undefined) room.difficulty = input.difficulty;
    if (input.seriesFormat !== undefined) room.seriesFormat = input.seriesFormat;
    if (input.duelMode !== undefined) {
      room.duelMode = input.duelMode;
      room.duelTargetScore = DUEL_TARGET_MODES[input.duelMode].targetScore;
    }
    if (input.maxPlayers !== undefined) room.maxPlayers = input.maxPlayers;
    if (input.action === 'start_preparing') room.status = 'starting';
    if (input.action === 'cancel') room.status = 'cancelled';
    room.updatedAt = new Date();

    return this.toPublic(room);
  }

  async setParticipantConnection(
    playerId: string,
    code: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ room: PublicRoom; changed: boolean } | null> {
    const room = this.roomsByCode.get(code);
    if (!room) return null;
    const p = room.players.get(playerId);
    if (!p || p.status === 'left') return null;
    const changed = p.status !== status;
    p.status = status;
    p.lastSeenAt = new Date();
    return { room: await this.toPublic(room), changed };
  }
}

export class PrismaRoomStore implements RoomStore {
  constructor(private readonly prisma: PrismaClient) {}

  async createRoom(input: CreateRoomInput): Promise<PublicRoom> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ROOM_TTL_MS);

    for (let attempt = 0; attempt < 10; attempt++) {
      const code = generateRoomCode();
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          return tx.room.create({
            data: {
              code,
              hostPlayerId: input.playerId,
              status: 'waiting',
              visibility: input.visibility,
              difficulty: input.difficulty,
              seriesFormat: input.seriesFormat ?? 'best_of_3',
              duelMode: input.duelMode ?? 'classic',
              duelTargetScore: DUEL_TARGET_MODES[input.duelMode ?? 'classic'].targetScore,
              maxPlayers: input.maxPlayers,
              expiresAt,
              players: {
                create: {
                  playerId: input.playerId,
                  role: 'host',
                  status: 'connected',
                  joinedAt: now,
                  lastSeenAt: now,
                },
              },
            },
            include: {
              players: {
                include: {
                  player: { select: { nickname: true, avatarId: true } },
                },
              },
            },
          });
        });

        return buildPublicRoom(created);
      } catch (err: unknown) {
        const codeErr = (err as { code?: string })?.code;
        if (codeErr === 'P2002') {
          continue; // Colisão de código -> tenta novamente
        }
        throw err;
      }
    }

    throw new RoomDomainError(
      'CODE_GENERATION_FAILED',
      500,
      'Não foi possível gerar um código único para a sala.'
    );
  }

  async getRoomByCode(code: string): Promise<PublicRoom | null> {
    const room = await this.prisma.room.findUnique({
      where: { code },
      include: {
        players: {
          include: {
            player: { select: { nickname: true, avatarId: true } },
          },
        },
      },
    });
    if (!room) return null;
    return buildPublicRoom(room);
  }

  async joinRoom(playerId: string, code: string): Promise<JoinRoomResult> {
    return this.prisma.$transaction(async (tx) => {
      // Lock de linha no PostgreSQL para impedir que 2 entradas concorrentes ocupem a última vaga
      const locked = await tx.$queryRaw<
        Array<{ id: string; status: string; maxPlayers: number }>
      >`SELECT "id", "status", "maxPlayers" FROM "Room" WHERE "code" = ${code} FOR UPDATE`;

      if (locked.length === 0) {
        throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
      }

      const roomRow = locked[0];
      if (roomRow.status === 'cancelled' || roomRow.status === 'finished') {
        throw new RoomDomainError('ROOM_CLOSED', 409, 'Esta sala já foi encerrada.');
      }
      if (roomRow.status !== 'waiting') {
        throw new RoomDomainError('ROOM_ALREADY_STARTED', 409, 'A sala não está mais aceitando entradas.');
      }

      const currentPlayers = await tx.roomPlayer.findMany({
        where: { roomId: roomRow.id },
      });

      const existing = currentPlayers.find((p) => p.playerId === playerId);
      const activeCount = currentPlayers.filter((p) => p.status !== 'left').length;
      const now = new Date();
      let eventType: JoinRoomResult['eventType'] = 'player_joined';

      if (existing && existing.status !== 'left') {
        eventType = existing.status === 'disconnected' ? 'player_reconnected' : 'none';
        await tx.roomPlayer.update({
          where: { id: existing.id },
          data: { status: 'connected', lastSeenAt: now },
        });
      } else {
        if (activeCount >= roomRow.maxPlayers) {
          throw new RoomDomainError(
            'ROOM_FULL',
            409,
            'A sala atingiu o limite máximo de participantes.'
          );
        }

        if (existing) {
          await tx.roomPlayer.update({
            where: { id: existing.id },
            data: { status: 'connected', role: 'player', joinedAt: now, lastSeenAt: now },
          });
        } else {
          await tx.roomPlayer.create({
            data: {
              roomId: roomRow.id,
              playerId,
              role: 'player',
              status: 'connected',
              joinedAt: now,
              lastSeenAt: now,
            },
          });
        }
      }

      const updatedRoom = await tx.room.update({
        where: { id: roomRow.id },
        data: { updatedAt: now },
        include: {
          players: {
            include: {
              player: { select: { nickname: true, avatarId: true } },
            },
          },
        },
      });

      return {
        room: buildPublicRoom(updatedRoom),
        eventType,
      };
    });
  }

  async leaveRoom(playerId: string, code: string): Promise<LeaveRoomResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; hostPlayerId: string; status: string }>
      >`SELECT "id", "hostPlayerId", "status" FROM "Room" WHERE "code" = ${code} FOR UPDATE`;

      if (locked.length === 0) {
        throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
      }

      const roomRow = locked[0];
      const currentPlayers = await tx.roomPlayer.findMany({
        where: { roomId: roomRow.id },
        orderBy: { joinedAt: 'asc' },
      });

      const leaving = currentPlayers.find((p) => p.playerId === playerId && p.status !== 'left');
      if (!leaving) {
        throw new RoomDomainError('NOT_A_PARTICIPANT', 404, 'Você não faz parte desta sala.');
      }

      const now = new Date();
      await tx.roomPlayer.update({
        where: { id: leaving.id },
        data: { status: 'left', role: 'player', lastSeenAt: now },
      });

      let hostChanged = false;
      let newHostPlayerId: string | undefined;
      let roomCancelled = false;
      let nextStatus = roomRow.status;
      let nextHostId = roomRow.hostPlayerId;

      if (roomRow.hostPlayerId === playerId) {
        const remaining = currentPlayers
          .filter((p) => p.status !== 'left' && p.playerId !== playerId)
          .sort((a, b) => {
            if (a.status === 'connected' && b.status !== 'connected') return -1;
            if (a.status !== 'connected' && b.status === 'connected') return 1;
            return a.joinedAt.getTime() - b.joinedAt.getTime();
          });

        if (remaining.length > 0) {
          const nextHost = remaining[0];
          await tx.roomPlayer.update({
            where: { id: nextHost.id },
            data: { role: 'host' },
          });
          nextHostId = nextHost.playerId;
          hostChanged = true;
          newHostPlayerId = nextHost.playerId;
        } else {
          nextStatus = 'cancelled';
          roomCancelled = true;
        }
      }

      const updatedRoom = await tx.room.update({
        where: { id: roomRow.id },
        data: {
          hostPlayerId: nextHostId,
          status: nextStatus,
          updatedAt: now,
        },
        include: {
          players: {
            include: {
              player: { select: { nickname: true, avatarId: true } },
            },
          },
        },
      });

      return {
        room: buildPublicRoom(updatedRoom),
        hostChanged,
        newHostPlayerId,
        roomCancelled,
      };
    });
  }

  async updateRoom(input: UpdateRoomInput): Promise<PublicRoom> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; hostPlayerId: string; status: string }>
      >`SELECT "id", "hostPlayerId", "status" FROM "Room" WHERE "code" = ${input.code} FOR UPDATE`;

      if (locked.length === 0) {
        throw new RoomDomainError('ROOM_NOT_FOUND', 404, 'Sala não encontrada.');
      }

      const roomRow = locked[0];
      if (roomRow.hostPlayerId !== input.playerId) {
        throw new RoomDomainError(
          'FORBIDDEN_HOST_ONLY',
          403,
          'Apenas o anfitrião pode alterar a sala.'
        );
      }
      if (roomRow.status !== 'waiting') {
        throw new RoomDomainError('ROOM_NOT_WAITING', 409, 'A sala não está mais em espera.');
      }

      const activeCount = await tx.roomPlayer.count({
        where: { roomId: roomRow.id, status: { not: 'left' } },
      });
      if (input.maxPlayers !== undefined && input.maxPlayers < activeCount) {
        throw new RoomDomainError(
          'CAPACITY_BELOW_ACTIVE',
          400,
          `O limite não pode ser menor que os ${activeCount} participantes atuais.`
        );
      }

      const updated = await tx.room.update({
        where: { id: roomRow.id },
        data: {
          ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
          ...(input.seriesFormat !== undefined ? { seriesFormat: input.seriesFormat } : {}),
          ...(input.duelMode !== undefined
            ? {
                duelMode: input.duelMode,
                duelTargetScore: DUEL_TARGET_MODES[input.duelMode].targetScore,
              }
            : {}),
          ...(input.maxPlayers !== undefined ? { maxPlayers: input.maxPlayers } : {}),
          ...(input.action === 'start_preparing' ? { status: 'starting' } : {}),
          ...(input.action === 'cancel' ? { status: 'cancelled' } : {}),
        },
        include: {
          players: {
            include: {
              player: { select: { nickname: true, avatarId: true } },
            },
          },
        },
      });

      return buildPublicRoom(updated);
    });
  }

  async setParticipantConnection(
    playerId: string,
    code: string,
    status: 'connected' | 'disconnected'
  ): Promise<{ room: PublicRoom; changed: boolean } | null> {
    const room = await this.prisma.room.findUnique({
      where: { code },
      include: { players: true },
    });
    if (!room) return null;

    const participant = room.players.find((p) => p.playerId === playerId && p.status !== 'left');
    if (!participant) return null;

    const changed = participant.status !== status;
    await this.prisma.roomPlayer.update({
      where: { id: participant.id },
      data: { status, lastSeenAt: new Date() },
    });

    const refreshed = await this.getRoomByCode(code);
    if (!refreshed) return null;
    return { room: refreshed, changed };
  }
}
