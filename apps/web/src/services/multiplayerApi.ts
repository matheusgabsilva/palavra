import type { DifficultyId } from '@chegar/game-engine';
import { getStoredPlayerToken, type PlayerAvatarId } from './playerApi';
import type { SeriesFormat } from './roomApi';

export interface PublicSeriesScoreEntry {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: 'host' | 'player';
  status: 'connected' | 'disconnected' | 'left';
  wins: number;
}

export interface PublicSeriesRoundSummary {
  gameId: string;
  roundNumber: number;
  startWord: string;
  targetWord: string;
  status: 'active' | 'paused' | 'finished';
  result: 'won' | 'no_winner' | null;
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
  status: 'in_progress' | 'finished' | 'cancelled';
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
  role: 'host' | 'player';
  status: 'connected' | 'disconnected' | 'left';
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
  status: 'active' | 'paused' | 'finished';
  result: 'won' | 'no_winner' | null;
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

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

function authHeaders(withJson = false): Record<string, string> {
  const token = getStoredPlayerToken();
  const headers: Record<string, string> = {};
  if (withJson) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function startMultiplayerGameApi(roomCode: string): Promise<PublicMultiplayerGame> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/start`, {
    method: 'POST',
    headers: authHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível iniciar a partida multiplayer.');
  }
  return data.game as PublicMultiplayerGame;
}

export async function startNextRoundApi(roomCode: string): Promise<PublicMultiplayerGame> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/rounds/next`, {
    method: 'POST',
    headers: authHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível iniciar a próxima rodada.');
  }
  return data.game as PublicMultiplayerGame;
}

export async function startNewSeriesApi(
  roomCode: string,
  seriesFormat?: SeriesFormat
): Promise<PublicMultiplayerGame> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/series/new`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(seriesFormat ? { seriesFormat } : {}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível iniciar uma nova série.');
  }
  return data.game as PublicMultiplayerGame;
}

export async function getRoomMultiplayerGameApi(roomCode: string): Promise<PublicMultiplayerGame> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(roomCode)}/game`, {
    headers: authHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Partida multiplayer não encontrada.');
  }
  return data.game as PublicMultiplayerGame;
}

export async function submitMultiplayerMoveApi(params: {
  gameId: string;
  word: string;
  turnVersion: number;
}): Promise<{ accepted: true; game: PublicMultiplayerGame; move: PublicMultiplayerMove }> {
  const res = await fetch(`${API_BASE}/api/v1/games/${encodeURIComponent(params.gameId)}/moves`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ word: params.word, turnVersion: params.turnVersion }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Jogada rejeitada.');
  }
  return data as { accepted: true; game: PublicMultiplayerGame; move: PublicMultiplayerMove };
}

export function subscribeMultiplayerGameEvents(
  gameId: string,
  handlers: {
    onGame: (game: PublicMultiplayerGame, eventName: string) => void;
    onConnectionChange?: (connected: boolean) => void;
  }
): () => void {
  const token = getStoredPlayerToken();
  if (!token) return () => {};

  const url = `${API_BASE}/api/v1/games/${encodeURIComponent(gameId)}/events?token=${encodeURIComponent(token)}`;
  const source = new EventSource(url);

  const handleEvt = (eventName: string) => (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data) as { game?: PublicMultiplayerGame };
      if (parsed.game) {
        handlers.onGame(parsed.game, eventName);
      }
    } catch {
      // Ignora payload inválido
    }
  };

  source.onopen = () => handlers.onConnectionChange?.(true);
  source.onerror = () => handlers.onConnectionChange?.(false);

  for (const evt of [
    'game_snapshot',
    'game_started',
    'round_started',
    'series_started',
    'series_finished',
    'turn_changed',
    'move_submitted',
    'game_won',
    'game_finished',
    'player_disconnected',
    'player_reconnected',
  ]) {
    source.addEventListener(evt, handleEvt(evt));
  }

  return () => {
    source.close();
  };
}
