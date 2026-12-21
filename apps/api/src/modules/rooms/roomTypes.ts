import crypto from 'node:crypto';
import {
  DIFFICULTIES,
  DUEL_TARGET_MODES,
  isValidDuelTargetMode,
  type DifficultyId,
  type DuelTargetMode,
} from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;
export const ROOM_MIN_PLAYERS = 2;
export const ROOM_MAX_PLAYERS = 8;
export const ROOM_TTL_MS = 4 * 60 * 60 * 1000; // 4 horas
export const ROOM_DISCONNECT_TIMEOUT_MS = 15_000; // 15 segundos de tolerância para reconexão SSE
export const ROOM_HEARTBEAT_INTERVAL_MS = 15_000;

export type RoomStatus = 'waiting' | 'starting' | 'in_progress' | 'finished' | 'cancelled';
export type RoomVisibility = 'public' | 'private';
export type RoomPlayerRole = 'host' | 'player';
export type RoomPlayerStatus = 'connected' | 'disconnected' | 'left';
export type SeriesFormat = 'best_of_3' | 'best_of_5' | 'best_of_7';

export const SERIES_FORMAT_TARGET_WINS: Record<SeriesFormat, number> = {
  best_of_3: 2,
  best_of_5: 3,
  best_of_7: 4,
};

export interface PublicRoomParticipant {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: RoomPlayerRole;
  status: RoomPlayerStatus;
  joinedAt: string;
  lastSeenAt: string;
}

export interface PublicRoom {
  id: string;
  code: string;
  hostPlayerId: string;
  status: RoomStatus;
  visibility: RoomVisibility;
  difficulty: DifficultyId;
  seriesFormat: SeriesFormat;
  targetWins: number;
  duelMode: DuelTargetMode;
  duelTargetScore: number;
  maxPlayers: number;
  activePlayerCount: number;
  availableSlots: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  participants: PublicRoomParticipant[];
}

export type RoomErrorCode =
  | 'INVALID_ROOM_CODE'
  | 'INVALID_DIFFICULTY'
  | 'INVALID_VISIBILITY'
  | 'INVALID_MAX_PLAYERS'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_CLOSED'
  | 'ROOM_ALREADY_STARTED'
  | 'ROOM_FULL'
  | 'NOT_A_PARTICIPANT'
  | 'FORBIDDEN_HOST_ONLY'
  | 'ROOM_NOT_WAITING'
  | 'CAPACITY_BELOW_ACTIVE'
  | 'INVALID_SERIES_FORMAT'
  | 'INVALID_DUEL_MODE'
  | 'CODE_GENERATION_FAILED';

export class RoomDomainError extends Error {
  constructor(
    public readonly code: RoomErrorCode,
    public readonly httpStatus: number,
    message: string
  ) {
    super(message);
    this.name = 'RoomDomainError';
  }
}

export function generateRoomCode(): string {
  const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function isValidDifficulty(value: unknown): value is DifficultyId {
  return typeof value === 'string' && value in DIFFICULTIES;
}

export function isValidSeriesFormat(value: unknown): value is SeriesFormat {
  return value === 'best_of_3' || value === 'best_of_5' || value === 'best_of_7';
}

export { isValidDuelTargetMode, DUEL_TARGET_MODES };

export function isValidVisibility(value: unknown): value is RoomVisibility {
  return value === 'public' || value === 'private';
}

export function isValidMaxPlayers(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= ROOM_MIN_PLAYERS &&
    value <= ROOM_MAX_PLAYERS
  );
}
