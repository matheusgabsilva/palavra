import type { DifficultyId, DuelTargetMode } from '@chegar/game-engine';
import { getStoredPlayerToken, type PlayerAvatarId } from './playerApi';

export interface PublicDuelParticipantScore {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: 'host' | 'player';
  connectionStatus: 'connected' | 'disconnected' | 'left';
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
  status: 'playing' | 'solved' | 'failed';
  earnedPoints: number;
  remainingSeconds: number | null;
  solveTimeMs: number | null;
}

export interface PublicDuelOpponentRoundState {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  connectionStatus: 'connected' | 'disconnected' | 'left';
  status: 'playing' | 'solved' | 'failed';
  earnedPoints: number;
  invalidAttempts: number;
  validMoves: number;
  solveTimeMs: number | null;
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
  status: 'active' | 'finished';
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
  status: 'playing' | 'solved' | 'failed';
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
  status: 'active' | 'finished';
  results: PublicDuelRoundHistoryResult[];
}

export interface PublicDuelMatch {
  id: string;
  roomId: string;
  roomCode: string;
  difficulty: DifficultyId;
  mode: DuelTargetMode;
  targetScore: number;
  status: 'in_progress' | 'finished' | 'cancelled';
  winnerPlayerId: string | null;
  leaderPlayerId: string | null;
  currentRoundNumber: number;
  scores: PublicDuelParticipantScore[];
  currentRound: PublicDuelRound | null;
  roundHistory: PublicDuelRoundHistoryItem[];
  startedAt: string;
  finishedAt: string | null;
}

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

function authHeaders(withJson = false): Record<string, string> {
  const token = getStoredPlayerToken();
  const headers: Record<string, string> = {};
  if (withJson) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function startDuelApi(roomCode: string): Promise<PublicDuelMatch> {
  const res = await fetch(
    `${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/duel/start`,
    {
      method: 'POST',
      headers: authHeaders(false),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível iniciar o duelo.');
  }
  return data.duel as PublicDuelMatch;
}

export async function getRoomDuelApi(roomCode: string): Promise<PublicDuelMatch> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/duel`, {
    headers: authHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Duelo não encontrado.');
  }
  return data.duel as PublicDuelMatch;
}

export class DuelMoveError extends Error {
  constructor(
    message: string,
    public readonly duel?: PublicDuelMatch
  ) {
    super(message);
  }
}

export async function submitDuelMoveApi(
  duelId: string,
  word: string
): Promise<{
  accepted: true;
  outcome: 'moved' | 'solved';
  earnedPoints: number;
  duel: PublicDuelMatch;
}> {
  const res = await fetch(`${API_BASE}/api/v1/duels/${encodeURIComponent(duelId)}/moves`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ word }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new DuelMoveError(data?.message ?? 'Jogada inválida.', data?.duel);
  }
  return data as {
    accepted: true;
    outcome: 'moved' | 'solved';
    earnedPoints: number;
    duel: PublicDuelMatch;
  };
}

export function subscribeDuelEvents(
  duelId: string,
  handlers: {
    onDuel: (duel: PublicDuelMatch, eventName: string) => void;
    onConnectionChange?: (connected: boolean) => void;
  }
): () => void {
  const token = getStoredPlayerToken();
  if (!token) return () => {};

  const url = `${API_BASE}/api/v1/duels/${encodeURIComponent(duelId)}/events?token=${encodeURIComponent(token)}`;
  const source = new EventSource(url);

  const handleEvt = (eventName: string) => (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data) as { duel?: PublicDuelMatch };
      if (parsed.duel) {
        handlers.onDuel(parsed.duel, eventName);
      }
    } catch {
      // Ignora payload inválido
    }
  };

  source.onopen = () => handlers.onConnectionChange?.(true);
  source.onerror = () => handlers.onConnectionChange?.(false);

  for (const evt of [
    'duel_snapshot',
    'duel_started',
    'duel_player_solved',
    'duel_round_finished',
    'duel_round_started',
    'duel_finished',
    'player_disconnected',
    'player_reconnected',
  ]) {
    source.addEventListener(evt, handleEvt(evt));
  }

  return () => {
    source.close();
  };
}
