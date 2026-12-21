import {
  DUEL_TARGET_MODES,
  DUEL_TARGET_MODE_LIST,
  type DifficultyId,
  type DuelTargetMode,
} from '@chegar/game-engine';
import { getStoredPlayerToken, type PlayerAvatarId } from './playerApi';

export { DUEL_TARGET_MODES, DUEL_TARGET_MODE_LIST, type DuelTargetMode };

export type RoomStatus = 'waiting' | 'starting' | 'in_progress' | 'finished' | 'cancelled';
export type RoomVisibility = 'public' | 'private';
export type SeriesFormat = 'best_of_3' | 'best_of_5' | 'best_of_7';

export const SERIES_FORMAT_META: Record<
  SeriesFormat,
  { label: string; shortLabel: string; targetWins: number; description: string }
> = {
  best_of_3: {
    label: 'Melhor de 3',
    shortLabel: 'MD3',
    targetWins: 2,
    description: 'Quem vencer 2 rodadas conquista a série',
  },
  best_of_5: {
    label: 'Melhor de 5',
    shortLabel: 'MD5',
    targetWins: 3,
    description: 'Quem vencer 3 rodadas conquista a série',
  },
  best_of_7: {
    label: 'Melhor de 7',
    shortLabel: 'MD7',
    targetWins: 4,
    description: 'Quem vencer 4 rodadas conquista a série',
  },
};

export interface PublicRoomParticipant {
  playerId: string;
  nickname: string;
  avatarId: PlayerAvatarId;
  role: 'host' | 'player';
  status: 'connected' | 'disconnected' | 'left';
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

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

function authHeaders(withJson = false): Record<string, string> {
  const token = getStoredPlayerToken();
  const headers: Record<string, string> = {};
  if (withJson) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function parseRoomResponse(res: Response, fallbackMsg: string): Promise<PublicRoom> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message ?? fallbackMsg);
  }
  return data.room as PublicRoom;
}

export async function createRoomApi(params: {
  visibility: RoomVisibility;
  difficulty: DifficultyId;
  seriesFormat?: SeriesFormat;
  duelMode?: DuelTargetMode;
  maxPlayers: number;
}): Promise<PublicRoom> {
  const res = await fetch(`${API_BASE}/api/v1/rooms`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(params),
  });
  return parseRoomResponse(res, 'Não foi possível criar a sala.');
}

export async function joinRoomApi(code: string): Promise<PublicRoom> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/join`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ code }),
  });
  return parseRoomResponse(res, 'Não foi possível entrar na sala.');
}

export async function getRoomApi(code: string): Promise<PublicRoom> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(code)}`, {
    headers: authHeaders(false),
  });
  return parseRoomResponse(res, 'Sala não encontrada.');
}

export async function updateRoomApi(
  code: string,
  patch: {
    difficulty?: DifficultyId;
    seriesFormat?: SeriesFormat;
    duelMode?: DuelTargetMode;
    maxPlayers?: number;
    action?: 'start_preparing' | 'cancel';
  }
): Promise<PublicRoom> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    headers: authHeaders(true),
    body: JSON.stringify(patch),
  });
  return parseRoomResponse(res, 'Não foi possível atualizar a sala.');
}

export async function leaveRoomApi(code: string): Promise<PublicRoom> {
  const res = await fetch(`${API_BASE}/api/v1/rooms/${encodeURIComponent(code)}/leave`, {
    method: 'POST',
    headers: authHeaders(false),
  });
  return parseRoomResponse(res, 'Não foi possível sair da sala.');
}

export function buildRoomInviteUrl(code: string): string {
  const configuredBase = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  const base = (configuredBase && configuredBase.trim()) || window.location.origin;
  return `${base.replace(/\/+$/, '')}/room/${code}`;
}

export function subscribeRoomEvents(
  code: string,
  handlers: {
    onRoom: (room: PublicRoom, eventName: string) => void;
    onCancelled: (room: PublicRoom) => void;
    onConnectionChange?: (connected: boolean) => void;
  }
): () => void {
  const token = getStoredPlayerToken();
  if (!token) return () => {};

  const url = `${API_BASE}/api/v1/rooms/${encodeURIComponent(code)}/events?token=${encodeURIComponent(token)}`;
  const source = new EventSource(url);

  const handleRoomEvent = (eventName: string) => (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data) as { room?: PublicRoom };
      if (parsed.room) {
        handlers.onRoom(parsed.room, eventName);
      }
    } catch {
      // Ignora payload malformado
    }
  };

  source.onopen = () => {
    handlers.onConnectionChange?.(true);
  };

  source.onerror = () => {
    handlers.onConnectionChange?.(false);
  };

  for (const evt of [
    'room_snapshot',
    'player_joined',
    'player_left',
    'player_disconnected',
    'player_reconnected',
    'room_updated',
    'host_changed',
  ]) {
    source.addEventListener(evt, handleRoomEvent(evt));
  }

  source.addEventListener('room_cancelled', (ev: MessageEvent) => {
    try {
      const parsed = JSON.parse(ev.data) as { room?: PublicRoom };
      if (parsed.room) {
        handlers.onCancelled(parsed.room);
      }
    } catch {
      // Ignora
    }
    source.close();
  });

  return () => {
    source.close();
  };
}
