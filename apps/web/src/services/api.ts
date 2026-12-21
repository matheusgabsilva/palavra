import type { DifficultyId } from '@chegar/game-engine';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

export interface ValidateStartResponse {
  valid: boolean;
  canonical?: string;
  normalized?: string;
  difficulty?: DifficultyId;
  wordLength?: number;
  maxJumps?: number;
  eligibleCount?: number;
  code?: string;
  message: string;
}

export interface DrawTargetResponse {
  difficulty: DifficultyId;
  wordLength: number;
  maxJumps: number;
  startWord: string;
  targetWord: string;
}

export interface ValidateCustomChallengeResponse {
  valid: boolean;
  difficulty?: DifficultyId;
  wordLength?: number;
  maxJumps?: number;
  startWord?: string;
  targetWord?: string;
  qualityScore?: number;
  code?: string;
  field?: 'startWord' | 'targetWord' | 'pair';
  message: string;
}

export interface PublicGame {
  id: string;
  difficulty: DifficultyId;
  wordLength: number;
  maxJumps: number;
  startWord: string;
  targetWord: string;
  ladder: string[];
  jumpsUsed: number;
  status: 'active' | 'won' | 'lost' | 'abandoned';
  stars: number | null;
  optimalDistance: number | null;
}

export interface MoveResponse {
  accepted: boolean;
  game: PublicGame;
  error?: {
    code: string;
    message: string;
  };
}

async function requestJson<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: body !== undefined ? 'POST' : 'GET',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Não foi possível conectar ao servidor da API. Verifique se o backend está ativo.');
  }

  const data = await response.json();
  if (!response.ok && response.status >= 500) {
    throw new Error(data?.message ?? 'Erro interno no servidor.');
  }
  return data as T;
}

export async function validateStartWordApi(
  startWord: string,
  difficulty: DifficultyId
): Promise<ValidateStartResponse> {
  return requestJson<ValidateStartResponse>('/api/v1/challenges/validate-start', {
    startWord,
    difficulty,
  });
}

export async function validateCustomChallengeApi(params: {
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
}): Promise<ValidateCustomChallengeResponse> {
  return requestJson<ValidateCustomChallengeResponse>('/api/v1/challenges/validate-custom', params);
}

export async function drawTargetApi(params: {
  startWord: string;
  difficulty: DifficultyId;
  previousTarget?: string;
}): Promise<DrawTargetResponse> {
  const res = await fetch(`${API_BASE}/api/v1/challenges/draw`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Erro ao sortear palavra-alvo.');
  }
  return data as DrawTargetResponse;
}

export async function createGameApi(params: {
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
}): Promise<PublicGame> {
  const res = await fetch(`${API_BASE}/api/v1/games`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível iniciar a partida.');
  }
  return data.game as PublicGame;
}

export async function getGameApi(gameId: string): Promise<PublicGame> {
  const res = await fetch(`${API_BASE}/api/v1/games/${gameId}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Partida não encontrada.');
  }
  return data.game as PublicGame;
}

export async function submitMoveApi(gameId: string, word: string): Promise<MoveResponse> {
  return requestJson<MoveResponse>(`/api/v1/games/${gameId}/move`, { word });
}

export async function undoMoveApi(gameId: string): Promise<PublicGame> {
  const data = await requestJson<{ game: PublicGame }>(`/api/v1/games/${gameId}/undo`, {});
  return data.game;
}

export async function restartGameApi(gameId: string): Promise<PublicGame> {
  const data = await requestJson<{ game: PublicGame }>(`/api/v1/games/${gameId}/restart`, {});
  return data.game;
}

export async function abandonGameApi(gameId: string): Promise<PublicGame> {
  const data = await requestJson<{ game: PublicGame }>(`/api/v1/games/${gameId}/abandon`, {});
  return data.game;
}
