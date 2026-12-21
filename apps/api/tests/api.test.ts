import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';

function createApiTestGraph(): WordGraph {
  return new WordGraph([
    { canonical: 'LADO', status: 'approved' },
    { canonical: 'LIDO', status: 'approved' },
    { canonical: 'LIGO', status: 'approved' },
    { canonical: 'FIGO', status: 'approved' },
    { canonical: 'ZULU', status: 'approved' },
    { canonical: 'XUXA', status: 'blocked' },
  ]);
}

describe('API — Integração de Desafios e Partidas (Fase 4)', () => {
  it('deve validar palavra inicial, sortear, re-sortear e impedir início com par inválido', async () => {
    const app = await buildApp({ graph: createApiTestGraph() });

    const invalidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-start',
      payload: { startWord: 'ZULU', difficulty: 'facil' },
    });
    assert.equal(invalidRes.statusCode, 422);
    assert.equal(invalidRes.json().code, 'NO_ELIGIBLE_TARGETS');

    const validRes = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-start',
      payload: { startWord: 'lado', difficulty: 'facil' },
    });
    assert.equal(validRes.statusCode, 200);
    assert.equal(validRes.json().valid, true);
    assert.equal(validRes.json().canonical, 'LADO');

    const draw1 = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/draw',
      payload: { startWord: 'LADO', difficulty: 'facil', seed: 10 },
    });
    assert.equal(draw1.statusCode, 200);
    const body1 = draw1.json();
    assert.equal(body1.startWord, 'LADO');
    assert.equal('optimalDistance' in body1, false); // não vazar distância ótima antes do jogo

    const draw2 = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/draw',
      payload: {
        startWord: 'LADO',
        difficulty: 'facil',
        previousTarget: body1.targetWord,
        seed: 10,
      },
    });
    assert.equal(draw2.statusCode, 200);
    assert.equal(draw2.json().startWord, 'LADO');
    assert.notEqual(draw2.json().targetWord, body1.targetWord);

    // Impedir criação de partida sem par válido
    const badGame = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'ZULU' },
    });
    assert.equal(badGame.statusCode, 422);
    assert.equal(badGame.json().code, 'INVALID_CHALLENGE_PAIR');

    await app.close();
  });

  it('deve executar uma partida completa pela API (LADO -> LIDO -> LIGO -> FIGO)', async () => {
    const app = await buildApp({ graph: createApiTestGraph() });

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'FIGO' },
    });
    assert.equal(createRes.statusCode, 201);
    const gameId = createRes.json().game.id;
    assert.equal(createRes.json().game.optimalDistance, null);

    const badMove = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${gameId}/move`,
      payload: { word: 'FIGO' },
    });
    assert.equal(badMove.statusCode, 422);
    assert.equal(badMove.json().error.code, 'INVALID_LETTER_DIFF');

    await app.inject({
      method: 'POST',
      url: `/api/v1/games/${gameId}/move`,
      payload: { word: 'LIDO' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/games/${gameId}/move`,
      payload: { word: 'LIGO' },
    });
    const winRes = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${gameId}/move`,
      payload: { word: 'FIGO' },
    });

    assert.equal(winRes.statusCode, 200);
    const winGame = winRes.json().game;
    assert.equal(winGame.status, 'won');
    assert.equal(winGame.jumpsUsed, 3);
    assert.equal(winGame.stars, 3);
    assert.equal(winGame.optimalDistance, 3);

    await app.close();
  });

  it('deve validar desafio personalizado e sortear desafio automático pela API (Fase 10)', async () => {
    const graph = createApiTestGraph();
    graph.addWords([
      { canonical: 'CASA', status: 'approved', familiarityTier: 'common', frequencyRank: 95 },
      { canonical: 'CASO', status: 'approved', familiarityTier: 'common', frequencyRank: 150 },
      { canonical: 'LADO', status: 'approved', familiarityTier: 'common', frequencyRank: 258 },
      { canonical: 'LIDO', status: 'approved', familiarityTier: 'common', frequencyRank: 4799 },
      { canonical: 'LIGO', status: 'approved', familiarityTier: 'common', frequencyRank: 1207 },
      { canonical: 'FIGO', status: 'approved', familiarityTier: 'familiar', frequencyRank: 29715 },
      { canonical: 'DIPSO', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    ]);
    const app = await buildApp({ graph });

    const validCustom = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-custom',
      payload: { difficulty: 'facil', startWord: 'lado', targetWord: 'figo' },
    });
    assert.equal(validCustom.statusCode, 200);
    assert.equal(validCustom.json().valid, true);
    assert.equal('optimalDistance' in validCustom.json(), false);

    const sameCustom = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-custom',
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'LADO' },
    });
    assert.equal(sameCustom.statusCode, 422);
    assert.equal(sameCustom.json().code, 'SAME_WORD');

    const blockedCustom = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-custom',
      payload: { difficulty: 'facil', startWord: 'XUXA', targetWord: 'FIGO' },
    });
    assert.equal(blockedCustom.statusCode, 422);
    assert.equal(blockedCustom.json().code, 'WORD_BLOCKED');

    const noPathCustom = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/validate-custom',
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'ZULU' },
    });
    assert.equal(noPathCustom.statusCode, 422);
    assert.equal(noPathCustom.json().code, 'NO_PATH_FOUND');

    const drawAuto = await app.inject({
      method: 'POST',
      url: '/api/v1/challenges/draw-auto',
      payload: { difficulty: 'facil', seed: 11 },
    });
    assert.equal(drawAuto.statusCode, 200);
    assert.notEqual(drawAuto.json().startWord, drawAuto.json().targetWord);

    await app.close();
  });
});
