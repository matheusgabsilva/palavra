import crypto from 'node:crypto';
import type { FastifyRequest } from 'fastify';

export const PLAYER_AVATAR_IDS = [
  'owl',
  'fox',
  'cat',
  'dog',
  'rabbit',
  'bear',
  'panda',
  'star',
] as const;

export type PlayerAvatarId = (typeof PLAYER_AVATAR_IDS)[number];

export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 24;

const AVATAR_SET = new Set<string>(PLAYER_AVATAR_IDS);
const NICKNAME_PATTERN = /^[\p{L}\p{N} _-]+$/u;

export function isValidAvatarId(value: unknown): value is PlayerAvatarId {
  return typeof value === 'string' && AVATAR_SET.has(value);
}

export function normalizeNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export type NicknameValidationResult =
  | { valid: true; nickname: string }
  | { valid: false; code: 'INVALID_NICKNAME'; message: string };

export function validateNickname(raw: unknown): NicknameValidationResult {
  if (typeof raw !== 'string') {
    return {
      valid: false,
      code: 'INVALID_NICKNAME',
      message: 'Informe um apelido válido.',
    };
  }

  const normalized = normalizeNickname(raw);
  if (normalized.length === 0) {
    return {
      valid: false,
      code: 'INVALID_NICKNAME',
      message: 'O apelido não pode ficar em branco.',
    };
  }

  if (normalized.length < NICKNAME_MIN_LENGTH) {
    return {
      valid: false,
      code: 'INVALID_NICKNAME',
      message: `O apelido precisa ter pelo menos ${NICKNAME_MIN_LENGTH} caracteres.`,
    };
  }

  if (normalized.length > NICKNAME_MAX_LENGTH) {
    return {
      valid: false,
      code: 'INVALID_NICKNAME',
      message: `O apelido pode ter no máximo ${NICKNAME_MAX_LENGTH} caracteres.`,
    };
  }

  if (!NICKNAME_PATTERN.test(normalized)) {
    return {
      valid: false,
      code: 'INVALID_NICKNAME',
      message: 'Use apenas letras, números, espaços, hífen (-) ou sublinhado (_).',
    };
  }

  return { valid: true, nickname: normalized };
}

/**
 * Gera um token opaco com 256 bits de entropia criptográfica.
 */
export function generatePlayerToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Calcula o hash SHA-256 hex do token para armazenamento seguro no banco.
 * O token original nunca é persistido no servidor.
 */
export function hashPlayerToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function extractPlayerToken(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 16) return token;
  }

  const customHeader = request.headers['x-player-token'];
  if (typeof customHeader === 'string') {
    const token = customHeader.trim();
    if (token.length >= 16) return token;
  }

  return null;
}
