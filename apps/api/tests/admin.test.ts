import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { loadAiConfig } from '../src/modules/ai/config.js';
import { AdminSessionStore } from '../src/modules/ai/adminAuth.js';

describe('Painel Administrativo — Autenticação e Sessão (Fase 6)', () => {
  it('deve autenticar via cookie HttpOnly, validar sessão, tratar expiração e fazer logout', async () => {
    const graph = new WordGraph([{ canonical: 'LADO', status: 'approved' }]);
    const aiConfig = loadAiConfig({ ADMIN_API_KEY: 'super-secret-admin' });

    const app = await buildApp({ graph, aiConfig });

    // Sem cookie -> 401
    const unauth = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
    });
    assert.equal(unauth.statusCode, 401);

    // Login com chave errada -> 401
    const badLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      payload: { adminKey: 'wrong-key' },
    });
    assert.equal(badLogin.statusCode, 401);

    // Login válido -> 200 + Set-Cookie HttpOnly
    const goodLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      payload: { adminKey: 'super-secret-admin' },
    });
    assert.equal(goodLogin.statusCode, 200);
    const setCookie = goodLogin.headers['set-cookie'];
    assert.ok(typeof setCookie === 'string' && setCookie.includes('HttpOnly'));

    const cookiePair = setCookie.split(';')[0];

    // Sessão válida com cookie
    const validSession = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      headers: { cookie: cookiePair },
    });
    assert.equal(validSession.statusCode, 200);
    assert.equal(validSession.json().authenticated, true);

    // Logout revoga sessão
    await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/logout',
      headers: { cookie: cookiePair },
    });

    const afterLogout = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      headers: { cookie: cookiePair },
    });
    assert.equal(afterLogout.statusCode, 401);

    await app.close();
  });

  it('deve detectar sessão expirada no AdminSessionStore', async () => {
    const store = new AdminSessionStore(10); // 10ms TTL
    const { token } = store.createSession();
    assert.equal(store.validateSession(token).valid, true);

    await new Promise((r) => setTimeout(r, 25));
    const expired = store.validateSession(token);
    assert.equal(expired.valid, false);
    assert.equal(expired.expired, true);
  });
});
