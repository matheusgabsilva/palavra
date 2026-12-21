import type { DifficultyId } from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import type { RoomPlayerRole, RoomPlayerStatus, SeriesFormat } from '../rooms/roomTypes.js';

export const TURN_DISCONNECT_TIMEOUT_MS = 60_000; // 60 segundos para reconexão antes de passar o turno
export const GAME_HEARTBEAT_INTERVAL_MS = 15_000;

export type MultiplayerGameStatus = 'active' | 'paused' | 'finished';
export type MultiplayerGameResult = 'won' | 'no_winner' | null;
export type MultiplayerSeriesStatus = 'in_progress' | 'finished' | 'cancelled';

export interface PublicSeriesScoreEntry {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: RoomPlayerRole;
  status: RoomPlayerStatus;
  wins: number;
}

export interface PublicSeriesRoundSummary {
  gameId: string;
  roundNumber: number;
  startWord: string;
  targetWord: string;
  status: MultiplayerGameStatus;
  result: MultiplayerGameResult;
  winnerPlayerId: string | null;
  winnerNickname: string | null;
  totalMoves: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface PublicMultiplayerSeries {
  id: string;
  roomId: string;
  roomCode: string;
  format: SeriesFormat;
  targetWins: number;
  status: MultiplayerSeriesStatus;
  winnerPlayerId: string | null;
  currentRoundNumber: number;
  scores: PublicSeriesScoreEntry[];
  rounds: PublicSeriesRoundSummary[];
  startedAt: string;
  finishedAt: string | null;
}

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
  seriesId: string | null;
  roundNumber: number;
  series: PublicMultiplayerSeries | null;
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
  | 'CHALLENGE_GENERATION_FAILED'
  | 'SERIES_NOT_FOUND'
  | 'SERIES_ALREADY_FINISHED'
  | 'SERIES_IN_PROGRESS'
  | 'ROUND_STILL_ACTIVE'
  | 'INVALID_SERIES_FORMAT';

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
