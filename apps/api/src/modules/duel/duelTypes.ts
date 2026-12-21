import type { DifficultyId, DuelTargetMode } from '@chegar/game-engine';
import type { PlayerAvatarId } from '../players/playerAuth.js';
import type { RoomPlayerRole, RoomPlayerStatus } from '../rooms/roomTypes.js';

export type DuelMatchStatus = 'in_progress' | 'finished' | 'cancelled';
export type DuelRoundStatus = 'active' | 'finished';
export type DuelPlayerRoundStatus = 'playing' | 'solved' | 'failed';

export interface PublicDuelParticipantScore {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: RoomPlayerRole;
  connectionStatus: RoomPlayerStatus;
  totalScore: number;
  progressPercent: number;
  roundsCompleted: number;
  roundsWon: number;
  bestRoundScore: number;
  fastestSolveMs: number | null;
  totalInvalidAttempts: number;
  isLeader: boolean;
}

export interface PublicDuelMyRoundState {
  ladder: string[];
  attemptNumber: number;
  invalidAttempts: number;
  validMoves: number;
  status: DuelPlayerRoundStatus;
  earnedPoints: number;
  remainingSeconds: number | null;
  solveTimeMs: number | null;
}

export interface PublicDuelOpponentRoundState {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  connectionStatus: RoomPlayerStatus;
  status: DuelPlayerRoundStatus;
  earnedPoints: number;
  invalidAttempts: number;
  validMoves: number;
  solveTimeMs: number | null;
  /** Revelado somente quando a rodada é encerrada */
  ladder: string[] | null;
}

export interface PublicDuelRound {
  id: string;
  roundNumber: number;
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  maxJumps: number;
  status: DuelRoundStatus;
  durationSeconds: number;
  startedAt: string;
  endsAt: string;
  serverNow: string;
  remainingSeconds: number;
  myState: PublicDuelMyRoundState;
  opponents: PublicDuelOpponentRoundState[];
}

export interface PublicDuelRoundHistoryResult {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  status: DuelPlayerRoundStatus;
  earnedPoints: number;
  invalidAttempts: number;
  solveTimeMs: number | null;
  ladder: string[];
}

export interface PublicDuelRoundHistoryItem {
  roundId: string;
  roundNumber: number;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  status: DuelRoundStatus;
  results: PublicDuelRoundHistoryResult[];
}

export interface PublicDuelMatch {
  id: string;
  roomId: string;
  roomCode: string;
  difficulty: DifficultyId;
  mode: DuelTargetMode;
  targetScore: number;
  status: DuelMatchStatus;
  winnerPlayerId: string | null;
  leaderPlayerId: string | null;
  currentRoundNumber: number;
  scores: PublicDuelParticipantScore[];
  currentRound: PublicDuelRound | null;
  roundHistory: PublicDuelRoundHistoryItem[];
  startedAt: string;
  finishedAt: string | null;
}

export interface PublicPlayerDuelStats {
  playerId: string;
  matchesPlayed: number;
  matchesWon: number;
  totalScore: number;
  challengesPlayed: number;
  challengesSolved: number;
  averageChallengeScore: number;
  bestChallengeScore: number;
  averageSolveTimeMs: number | null;
  fastestSolveMs: number | null;
  averageInvalidAttempts: number;
  solveRatePercent: number;
}

export type DuelErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'FORBIDDEN_HOST_ONLY'
  | 'ROOM_INVALID_STATE'
  | 'NOT_ENOUGH_PLAYERS'
  | 'DUEL_IN_PROGRESS'
  | 'DUEL_NOT_FOUND'
  | 'DUEL_FINISHED'
  | 'NOT_IN_DUEL'
  | 'ROUND_NOT_FOUND'
  | 'ROUND_FINISHED'
  | 'PLAYER_ROUND_ALREADY_FINISHED'
  | 'INVALID_MOVE'
  | 'WORD_ALREADY_USED'
  | 'CHALLENGE_GENERATION_FAILED';

export class DuelDomainError extends Error {
  constructor(
    public readonly code: DuelErrorCode,
    public readonly httpStatus: number,
    message: string,
    public readonly reasonCode?: string
  ) {
    super(message);
    this.name = 'DuelDomainError';
  }
}
