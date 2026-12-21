import type { FastifyInstance } from 'fastify';
import {
  extractPlayerToken,
  isValidAvatarId,
  PLAYER_AVATAR_IDS,
  validateNickname,
  type PlayerAvatarId,
} from './playerAuth.js';
import type { PlayerStore } from './playerStore.js';

export function registerPlayerRoutes(app: FastifyInstance, playerStore: PlayerStore): void {
  app.post<{
    Body: { nickname?: unknown; avatarId?: unknown };
  }>('/api/v1/players/register', async (request, reply) => {
    const { nickname, avatarId } = request.body ?? {};

    const nickRes = validateNickname(nickname);
    if (!nickRes.valid) {
      return reply.status(400).send({
        code: nickRes.code,
        message: nickRes.message,
      });
    }

    const chosenAvatar: PlayerAvatarId = isValidAvatarId(avatarId)
      ? avatarId
      : PLAYER_AVATAR_IDS[0];
    if (avatarId !== undefined && !isValidAvatarId(avatarId)) {
      return reply.status(400).send({
        code: 'INVALID_AVATAR',
        message: 'Avatar inválido.',
      });
    }

    const { player, token } = await playerStore.register({
      nickname: nickRes.nickname,
      avatarId: chosenAvatar,
    });

    return reply.status(201).send({
      player,
      token,
    });
  });

  app.get('/api/v1/players/me', async (request, reply) => {
    const token = extractPlayerToken(request);
    if (!token) {
      return reply.status(401).send({
        code: 'PLAYER_TOKEN_MISSING',
        message: 'Token de identidade do jogador ausente.',
      });
    }

    const player = await playerStore.findByToken(token);
    if (!player) {
      return reply.status(401).send({
        code: 'PLAYER_TOKEN_INVALID',
        message: 'Identidade de jogador não encontrada ou token inválido.',
      });
    }

    return { player };
  });

  app.patch<{
    Body: { nickname?: unknown; avatarId?: unknown };
  }>('/api/v1/players/me', async (request, reply) => {
    const token = extractPlayerToken(request);
    if (!token) {
      return reply.status(401).send({
        code: 'PLAYER_TOKEN_MISSING',
        message: 'Token de identidade do jogador ausente.',
      });
    }

    const { nickname, avatarId } = request.body ?? {};
    const patch: { nickname?: string; avatarId?: PlayerAvatarId } = {};

    if (nickname !== undefined) {
      const nickRes = validateNickname(nickname);
      if (!nickRes.valid) {
        return reply.status(400).send({
          code: nickRes.code,
          message: nickRes.message,
        });
      }
      patch.nickname = nickRes.nickname;
    }

    if (avatarId !== undefined) {
      if (!isValidAvatarId(avatarId)) {
        return reply.status(400).send({
          code: 'INVALID_AVATAR',
          message: 'Avatar inválido.',
        });
      }
      patch.avatarId = avatarId;
    }

    if (patch.nickname === undefined && patch.avatarId === undefined) {
      return reply.status(400).send({
        code: 'EMPTY_UPDATE',
        message: 'Informe apelido ou avatar para atualizar.',
      });
    }

    const updated = await playerStore.updateByToken(token, patch);
    if (!updated) {
      return reply.status(401).send({
        code: 'PLAYER_TOKEN_INVALID',
        message: 'Identidade de jogador não encontrada ou token inválido.',
      });
    }

    return { player: updated };
  });
}
