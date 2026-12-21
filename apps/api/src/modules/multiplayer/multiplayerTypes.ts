import type { DifficultyId } from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import type { RoomPlayerRole, RoomPlayerStatus } from '../rooms/roomTypes.js';

export const TURN_DISCONNECT_TIMEOUT_MS = 60_000; // 60 segundos para reconexão antes de passar o turno
export const GAME_HEARTBEAT_INTERVAL_MS = 15_000;

export type MultiplayerGameStatus = 'active' | 'paused' | 'finished';
export type MultiplayerGameResult = 'won' | 'no_winner' | null;

export interface PublicMultiplayerMove {
  id: number;
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  word: string;
  moveNumber: number;
  turnVersion: number;
  createdAt: string;
}

export interface PublicMultiplayerParticipant {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: RoomPlayerRole;
  status: RoomPlayerStatus;
  movesCount: number;
}

export interface PublicMultiplayerGame {
  id: string;
  roomId: string;
  roomCode: string;
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  maxJumps: number;
  status: MultiplayerGameStatus;
  result: MultiplayerGameResult;
  turnOrder: string[];
  currentTurnIndex: number;
  currentTurnPlayerId: string;
  turnVersion: number;
  totalMoves: number;
  winnerPlayerId: string | null;
  ladder: string[];
  moves: PublicMultiplayerMove[];
  participants: PublicMultiplayerParticipant[];
  turnStartedAt: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
}

export type MultiplayerErrorCode =
  | 'NOT_YOUR_TURN'
  | 'STALE_TURN_VERSION'
  | 'GAME_FINISHED'
  | 'GAME_PAUSED'
  | 'WORD_ALREADY_USED'
  | 'INVALID_MOVE'
  | 'PLAYER_NOT_IN_GAME'
  | 'FORBIDDEN_HOST_ONLY'
  | 'NOT_ENOUGH_PLAYERS'
  | 'PLAYERS_NOT_CONNECTED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_INVALID_STATE'
  | 'GAME_NOT_FOUND'
  | 'CHALLENGE_GENERATION_FAILED';

export class MultiplayerDomainError extends Error {
  constructor(
    public readonly code: MultiplayerErrorCode,
    public readonly httpStatus: number,
    message: string,
    public readonly reasonCode?: string
  ) {
    super(message);
    this.name = 'MultiplayerDomainError';
  }
}
