import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { hashPlayerToken, validateNickname } from '../src/modules/players/playerAuth.js';
import { InMemoryPlayerStore, PrismaPlayerStore } from '../src/modules/players/playerStore.js';

function loadDatabaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.resolve(process.cwd(), '..', '..', '.env');
  if (!fs.existsSync(envPath)) return null;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('DATABASE_URL=')) {
      return line.slice('DATABASE_URL='.length).trim();
    }
  }
  return null;
}

describe('Identidade de Jogadores — Fase 12', () => {
  it('deve validar regras de apelido (trim, tamanho e caracteres)', () => {
    assert.equal(validateNickname('   ').valid, false);
    assert.equal(validateNickname('A').valid, false);
    assert.equal(validateNickname('A'.repeat(25)).valid, false);
    assert.equal(validateNickname('João@123').valid, false);

    const ok = validateNickname('  Maria   Clara  ');
    assert.equal(ok.valid, true);
    if (ok.valid) assert.equal(ok.nickname, 'Maria Clara');
  });

  it('deve registrar, autenticar por token, atualizar perfil e impedir impersonação', async () => {
    const store = new InMemoryPlayerStore();
    const app = await buildApp({
      graph: new WordGraph([{ canonical: 'CASA', status: 'approved' }]),
      playerStore: store,
    });

    // Registro jogador A
    const regA = await app.inject({
      method: 'POST',
      url: '/api/v1/players/register',
      payload: { nickname: '  Jogador A  ', avatarId: 'fox' },
    });
    assert.equal(regA.statusCode, 201);
    const bodyA = regA.json();
    assert.equal(bodyA.player.nickname, 'Jogador A');
    assert.equal(bodyA.player.avatarId, 'fox');
    assert.ok(typeof bodyA.token === 'string' && bodyA.token.length >= 32);
    assert.equal('tokenHash' in bodyA.player, false);

    // Registro jogador B
    const regB = await app.inject({
      method: 'POST',
      url: '/api/v1/players/register',
      payload: { nickname: 'Jogador B', avatarId: 'cat' },
    });
    const bodyB = regB.json();

    // Token ausente -> 401
    const missingRes = await app.inject({
      method: 'GET',
      url: '/api/v1/players/me',
    });
    assert.equal(missingRes.statusCode, 401);
    assert.equal(missingRes.json().code, 'PLAYER_TOKEN_MISSING');

    // Token inválido -> 401
    const invalidRes = await app.inject({
      method: 'GET',
      url: '/api/v1/players/me',
      headers: { Authorization: 'Bearer token-invalido-1234567890' },
    });
    assert.equal(invalidRes.statusCode, 401);
    assert.equal(invalidRes.json().code, 'PLAYER_TOKEN_INVALID');

    // Recuperação de perfil A (nunca expõe token ou tokenHash)
    const meA = await app.inject({
      method: 'GET',
      url: '/api/v1/players/me',
      headers: { Authorization: `Bearer ${bodyA.token}` },
    });
    assert.equal(meA.statusCode, 200);
    assert.equal(meA.json().player.id, bodyA.player.id);
    assert.equal('token' in meA.json(), false);
    assert.equal('tokenHash' in meA.json().player, false);

    // Atualização de perfil A (tentando enviar id do jogador B no body — deve ser ignorado!)
    const patchA = await app.inject({
      method: 'PATCH',
      url: '/api/v1/players/me',
      headers: { Authorization: `Bearer ${bodyA.token}` },
      payload: { id: bodyB.player.id, nickname: 'Novo Nome A', avatarId: 'owl' },
    });
    assert.equal(patchA.statusCode, 200);
    assert.equal(patchA.json().player.id, bodyA.player.id);
    assert.equal(patchA.json().player.nickname, 'Novo Nome A');
    assert.equal(patchA.json().player.avatarId, 'owl');

    // Perfil B permanece intacto
    const meB = await app.inject({
      method: 'GET',
      url: '/api/v1/players/me',
      headers: { Authorization: `Bearer ${bodyB.token}` },
    });
    assert.equal(meB.json().player.nickname, 'Jogador B');
    assert.equal(meB.json().player.avatarId, 'cat');

    // Token de jogador não autentica rotas admin
    const adminAttempt = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard',
      headers: { Authorization: `Bearer ${bodyA.token}` },
    });
    assert.ok(adminAttempt.statusCode === 401 || adminAttempt.statusCode === 503);

    await app.close();
  });

  it('deve persistir identidade real no PostgreSQL com hash de token e sobreviver à reinicialização do PrismaClient', async (t) => {
    const dbUrl = loadDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL não configurada.');
      return;
    }

    const prisma1 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma1.$connect();
    const store1 = new PrismaPlayerStore(prisma1);

    const { player, token } = await store1.register({
      nickname: 'Teste_PG_12',
      avatarId: 'star',
    });

    // Verifica que o banco armazenou apenas o hash e não o token em texto puro
    const rawRow = await prisma1.player.findUnique({ where: { id: player.id } });
    assert.ok(rawRow);
    assert.equal(rawRow.tokenHash, hashPlayerToken(token));
    assert.notEqual(rawRow.tokenHash, token);
    await prisma1.$disconnect();

    // Simula reinicialização do serviço criando uma nova instância PrismaClient/PrismaPlayerStore
    const prisma2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma2.$connect();
    const store2 = new PrismaPlayerStore(prisma2);

    const recovered = await store2.findByToken(token);
    assert.ok(recovered);
    assert.equal(recovered.id, player.id);
    assert.equal(recovered.nickname, 'Teste_PG_12');

    const updated = await store2.updateByToken(token, {
      nickname: 'Teste_PG_Editado',
      avatarId: 'panda',
    });
    assert.ok(updated);
    assert.equal(updated.nickname, 'Teste_PG_Editado');
    assert.equal(updated.avatarId, 'panda');

    // Limpeza do registro de teste
    await prisma2.player.delete({ where: { id: player.id } });
    await prisma2.$disconnect();
  });
});
