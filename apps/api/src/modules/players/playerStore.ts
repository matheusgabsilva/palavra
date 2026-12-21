import crypto from 'node:crypto';
import type { PrismaClient, Player as PrismaPlayerRow } from '@prisma/client';
import {
  generatePlayerToken,
  hashPlayerToken,
  type PlayerAvatarId,
} from './playerAuth.js';

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
}

export interface RegisterPlayerResult {
  player: PublicPlayer;
  token: string;
}

export interface PlayerStore {
  register(input: { nickname: string; avatarId: PlayerAvatarId }): Promise<RegisterPlayerResult>;
  findByToken(token: string): Promise<PublicPlayer | null>;
  updateByToken(
    token: string,
    patch: { nickname?: string; avatarId?: PlayerAvatarId }
  ): Promise<PublicPlayer | null>;
}

function toPublicPlayer(row: {
  id: string;
  nickname: string;
  avatarId: string;
  createdAt: Date;
  updatedAt: Date;
  lastSeenAt: Date;
}): PublicPlayer {
  return {
    id: row.id,
    nickname: row.nickname,
    avatarId: row.avatarId as PlayerAvatarId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
  };
}

export class InMemoryPlayerStore implements PlayerStore {
  private readonly byTokenHash = new Map<
    string,
    {
      id: string;
      tokenHash: string;
      nickname: string;
      avatarId: PlayerAvatarId;
      createdAt: Date;
      updatedAt: Date;
      lastSeenAt: Date;
    }
  >();

  async register(input: {
    nickname: string;
    avatarId: PlayerAvatarId;
  }): Promise<RegisterPlayerResult> {
    const token = generatePlayerToken();
    const tokenHash = hashPlayerToken(token);
    const now = new Date();
    const record = {
      id: crypto.randomUUID(),
      tokenHash,
      nickname: input.nickname,
      avatarId: input.avatarId,
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
    };
    this.byTokenHash.set(tokenHash, record);
    return {
      player: toPublicPlayer(record),
      token,
    };
  }

  async findByToken(token: string): Promise<PublicPlayer | null> {
    const tokenHash = hashPlayerToken(token);
    const record = this.byTokenHash.get(tokenHash);
    if (!record) return null;
    record.lastSeenAt = new Date();
    return toPublicPlayer(record);
  }

  async updateByToken(
    token: string,
    patch: { nickname?: string; avatarId?: PlayerAvatarId }
  ): Promise<PublicPlayer | null> {
    const tokenHash = hashPlayerToken(token);
    const record = this.byTokenHash.get(tokenHash);
    if (!record) return null;

    const now = new Date();
    if (patch.nickname !== undefined) record.nickname = patch.nickname;
    if (patch.avatarId !== undefined) record.avatarId = patch.avatarId;
    record.updatedAt = now;
    record.lastSeenAt = now;
    return toPublicPlayer(record);
  }
}

export class PrismaPlayerStore implements PlayerStore {
  constructor(private readonly prisma: PrismaClient) {}

  async register(input: {
    nickname: string;
    avatarId: PlayerAvatarId;
  }): Promise<RegisterPlayerResult> {
    const token = generatePlayerToken();
    const tokenHash = hashPlayerToken(token);
    const now = new Date();

    const created: PrismaPlayerRow = await this.prisma.player.create({
      data: {
        tokenHash,
        nickname: input.nickname,
        avatarId: input.avatarId,
        lastSeenAt: now,
      },
    });

    return {
      player: toPublicPlayer(created),
      token,
    };
  }

  async findByToken(token: string): Promise<PublicPlayer | null> {
    const tokenHash = hashPlayerToken(token);
    const existing = await this.prisma.player.findUnique({
      where: { tokenHash },
    });
    if (!existing) return null;

    const updated = await this.prisma.player.update({
      where: { id: existing.id },
      data: { lastSeenAt: new Date() },
    });
    return toPublicPlayer(updated);
  }

  async updateByToken(
    token: string,
    patch: { nickname?: string; avatarId?: PlayerAvatarId }
  ): Promise<PublicPlayer | null> {
    const tokenHash = hashPlayerToken(token);
    const existing = await this.prisma.player.findUnique({
      where: { tokenHash },
    });
    if (!existing) return null;

    const updated = await this.prisma.player.update({
      where: { id: existing.id },
      data: {
        ...(patch.nickname !== undefined ? { nickname: patch.nickname } : {}),
        ...(patch.avatarId !== undefined ? { avatarId: patch.avatarId } : {}),
        lastSeenAt: new Date(),
      },
    });
    return toPublicPlayer(updated);
  }
}
