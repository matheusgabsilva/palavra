export type PlayerAvatarId =
  | 'owl'
  | 'fox'
  | 'cat'
  | 'dog'
  | 'rabbit'
  | 'bear'
  | 'panda'
  | 'star';

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
}

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';
export const PLAYER_TOKEN_STORAGE_KEY = 'chegar_player_token';

export function getStoredPlayerToken(): string | null {
  try {
    return window.localStorage.getItem(PLAYER_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredPlayerToken(token: string): void {
  try {
    window.localStorage.setItem(PLAYER_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignora falha de storage em modo privado
  }
}

export function clearStoredPlayerToken(): void {
  try {
    window.localStorage.removeItem(PLAYER_TOKEN_STORAGE_KEY);
  } catch {
    // Ignora falha de storage
  }
}

export async function registerPlayerApi(params: {
  nickname: string;
  avatarId: PlayerAvatarId;
}): Promise<PublicPlayer> {
  const res = await fetch(`${API_BASE}/api/v1/players/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? 'Não foi possível criar seu perfil.');
  }
  if (typeof data.token === 'string') {
    setStoredPlayerToken(data.token);
  }
  return data.player as PublicPlayer;
}

export async function getMyProfileApi(): Promise<PublicPlayer | null> {
  const token = getStoredPlayerToken();
  if (!token) return null;

  const res = await fetch(`${API_BASE}/api/v1/players/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearStoredPlayerToken();
    return null;
  }
  if (!res.ok) {
    throw new Error('Não foi possível recuperar seu perfil.');
  }
  const data = await res.json();
  return data.player as PublicPlayer;
}

export async function updateMyProfileApi(params: {
  nickname?: string;
  avatarId?: PlayerAvatarId;
}): Promise<PublicPlayer> {
  const token = getStoredPlayerToken();
  if (!token) {
    throw new Error('Identidade não encontrada. Crie seu perfil novamente.');
  }

  const res = await fetch(`${API_BASE}/api/v1/players/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401) clearStoredPlayerToken();
    throw new Error(data?.message ?? 'Não foi possível atualizar seu perfil.');
  }
  return data.player as PublicPlayer;
}
