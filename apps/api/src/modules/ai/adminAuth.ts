import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AiConfig } from './config.js';

export const ADMIN_COOKIE_NAME = 'chegar_admin_session';
const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function verifyAdminKey(provided: string, expected: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export class AdminSessionStore {
  private readonly sessions = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = DEFAULT_SESSION_TTL_MS) {
    this.ttlMs = ttlMs;
  }

  createSession(): { token: string; expiresAt: number } {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + this.ttlMs;
    this.sessions.set(token, expiresAt);
    return { token, expiresAt };
  }

  validateSession(token: string | undefined): { valid: boolean; expiresAt?: number; expired?: boolean } {
    if (!token) return { valid: false };
    const expiresAt = this.sessions.get(token);
    if (!expiresAt) return { valid: false };
    if (Date.now() > expiresAt) {
      this.sessions.delete(token);
      return { valid: false, expired: true };
    }
    return { valid: true, expiresAt };
  }

  revokeSession(token: string | undefined): void {
    if (token) {
      this.sessions.delete(token);
    }
  }
}

export function authorizeAdminRequest(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AiConfig,
  sessionStore: AdminSessionStore
): boolean {
  if (!config.adminApiKey) {
    reply.status(503).send({
      code: 'ADMIN_DISABLED',
      message: 'Endpoints administrativos desabilitados (ADMIN_API_KEY não configurada).',
    });
    return false;
  }

  // 1. Verifica header x-admin-key (uso programático / scripts)
  const headerKey = request.headers['x-admin-key'];
  if (typeof headerKey === 'string' && headerKey.length > 0) {
    if (verifyAdminKey(headerKey, config.adminApiKey)) {
      return true;
    }
    reply.status(401).send({
      code: 'UNAUTHORIZED',
      message: 'Credencial administrativa inválida.',
    });
    return false;
  }

  // 2. Verifica cookie HttpOnly de sessão administrativa
  const cookies = parseCookies(request.headers.cookie);
  const sessionToken = cookies[ADMIN_COOKIE_NAME];
  const session = sessionStore.validateSession(sessionToken);

  if (session.valid) {
    return true;
  }

  reply.status(401).send({
    code: session.expired ? 'SESSION_EXPIRED' : 'UNAUTHORIZED',
    message: session.expired
      ? 'Sessão administrativa expirada. Faça login novamente.'
      : 'Autenticação administrativa necessária.',
  });
  return false;
}
