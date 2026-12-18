import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ChallengeGenerator, WordGraph, findShortestPath } from '../dist/index.js';

function createChallengeTestGraph(): WordGraph {
  return new WordGraph([
    { canonical: 'LADO', status: 'approved' },
    { canonical: 'LIDO', status: 'approved' },
    { canonical: 'LIGO', status: 'approved' },
    { canonical: 'FIGO', status: 'approved' },
    { canonical: 'CASA', status: 'approved' },
    { canonical: 'CAMA', status: 'approved' },
    // Palavra isolada (sem vizinhos -> sem destinos)
    { canonical: 'ZULU', status: 'approved' },
    // Palavra bloqueada
    { canonical: 'XUXA', status: 'blocked' },
    // Cadeia real de distância 8 sem atalhos (AAAA -> BBBB -> CCCC)
    { canonical: 'AAAA', status: 'approved' },
    { canonical: 'BAAA', status: 'approved' },
    { canonical: 'BBAA', status: 'approved' },
    { canonical: 'BBBA', status: 'approved' },
    { canonical: 'BBBB', status: 'approved' },
    { canonical: 'CBBB', status: 'approved' },
    { canonical: 'CCBB', status: 'approved' },
    { canonical: 'CCCB', status: 'approved' },
    { canonical: 'CCCC', status: 'approved' }, // distância 8 de AAAA -> fora do limite 7!
  ]);
}

describe('Game Engine — Gerador de Desafios (Fase 4)', () => {
  it('deve validar palavra inicial válida, inválida, bloqueada e sem destinos', () => {
    const gen = new ChallengeGenerator(createChallengeTestGraph());

    const empty = gen.validateStartWord('', 'facil');
    assert.equal(empty.valid, false);
    if (!empty.valid) assert.equal(empty.code, 'EMPTY_WORD');

    const wrongLen = gen.validateStartWord('CASAS', 'facil');
    assert.equal(wrongLen.valid, false);
    if (!wrongLen.valid) assert.equal(wrongLen.code, 'INVALID_LENGTH');

    const blocked = gen.validateStartWord('XUXA', 'facil');
    assert.equal(blocked.valid, false);
    if (!blocked.valid) assert.equal(blocked.code, 'WORD_BLOCKED');

    const notFound = gen.validateStartWord('XXXX', 'facil');
    assert.equal(notFound.valid, false);
    if (!notFound.valid) assert.equal(notFound.code, 'WORD_NOT_FOUND');

    const noTargets = gen.validateStartWord('ZULU', 'facil');
    assert.equal(noTargets.valid, false);
    if (!noTargets.valid) assert.equal(noTargets.code, 'NO_ELIGIBLE_TARGETS');

    const valid = gen.validateStartWord('lado', 'facil');
    assert.equal(valid.valid, true);
    if (valid.valid) {
      assert.equal(valid.canonical, 'LADO');
      assert.equal(valid.eligibleCount, 3); // LIDO, LIGO, FIGO
    }
  });

  it('nunca deve sortear destino acima do limite de saltos nem desconectado', () => {
    const graph = createChallengeTestGraph();
    const gen = new ChallengeGenerator(graph);

    for (let seed = 1; seed <= 20; seed++) {
      const drawn = gen.drawTarget('AAAA', 'facil', { seed });
      assert.ok(drawn);
      assert.notEqual(drawn.targetWord, 'CCCC'); // distância 8 > limite 7
      assert.ok(drawn.optimalDistance >= 1 && drawn.optimalDistance <= 7);
      const bfs = findShortestPath(graph, drawn.startWord, drawn.targetWord);
      assert.equal(bfs.found, true);
    }
  });

  it('deve re-sortear mantendo a origem e evitando repetição imediata', () => {
    const gen = new ChallengeGenerator(createChallengeTestGraph());
    const first = gen.drawTarget('LADO', 'facil', { seed: 42 });
    assert.ok(first);

    const second = gen.drawTarget('LADO', 'facil', {
      previousTarget: first.targetWord,
      seed: 42,
    });
    assert.ok(second);
    assert.equal(second.startWord, 'LADO');
    assert.notEqual(second.targetWord, first.targetWord);
  });

  it('deve ser determinístico quando uma seed é informada', () => {
    const gen = new ChallengeGenerator(createChallengeTestGraph());
    const a = gen.drawTarget('LADO', 'facil', { seed: 123 });
    const b = gen.drawTarget('LADO', 'facil', { seed: 123 });
    assert.deepEqual(a, b);
  });
});
