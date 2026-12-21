import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ChallengeGenerator,
  WordGraph,
  evaluateChallengeQuality,
  findCuratedTargets,
  findShortestPath,
} from '../dist/index.js';

function createFamiliarityGraph(): WordGraph {
  return new WordGraph([
    // Caminho 1 (common puro): CASA -> CAMA -> LAMA -> LATA
    { canonical: 'CASA', status: 'approved', familiarityTier: 'common', frequencyRank: 95 },
    { canonical: 'CAMA', status: 'approved', familiarityTier: 'common', frequencyRank: 500 },
    { canonical: 'LAMA', status: 'approved', familiarityTier: 'common', frequencyRank: 2000 },
    { canonical: 'LATA', status: 'approved', familiarityTier: 'common', frequencyRank: 3000 },
    // Caminho alternativo via familiar: CASA -> PASA -> LATA (não existe PASA, usamos CAPA -> LAPA -> LATA)
    { canonical: 'CAPA', status: 'approved', familiarityTier: 'common', frequencyRank: 2500 },
    { canonical: 'LAPA', status: 'approved', familiarityTier: 'familiar', frequencyRank: 18000 },
    // Palavra rara conectada diretamente a CASA, mas que NÃO deve ser sorteada quando há comuns
    { canonical: 'CASO', status: 'approved', familiarityTier: 'common', frequencyRank: 150 },
    { canonical: 'RASO', status: 'approved', familiarityTier: 'familiar', frequencyRank: 16000 },
    { canonical: 'DIPSO', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    { canonical: 'XAXA', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    { canonical: 'CAXA', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    // Caminho apenas via rara até um destino comum (para testar filtro do caminho inteiro)
    { canonical: 'BABA', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    { canonical: 'CABA', status: 'approved', familiarityTier: 'rare', frequencyRank: null },
    { canonical: 'DABA', status: 'approved', familiarityTier: 'common', frequencyRank: 4000 },
  ]);
}

describe('Game Engine — Qualidade Lexical e Curadoria (Fase 9)', () => {
  it('deve priorizar destinos common e excluir palavras rare e caminhos com intermediárias raras', () => {
    const graph = createFamiliarityGraph();
    const gen = new ChallengeGenerator(graph);

    const curated = findCuratedTargets(graph, 'CASA', 'facil');
    assert.equal(curated.layer, 'common_only');

    const normalizedTargets = new Set(curated.targets.map((t) => t.normalized));
    assert.equal(normalizedTargets.has('LATA'), true);
    assert.equal(normalizedTargets.has('CAXA'), false);
    assert.equal(normalizedTargets.has('DABA'), false); // só alcançável por CABA/BABA (rare)

    for (let seed = 1; seed <= 30; seed++) {
      const drawn = gen.drawTarget('CASA', 'facil', { seed });
      assert.ok(drawn);
      assert.equal(drawn.targetTier, 'common');
      assert.notEqual(drawn.targetWord, 'CAXA');
      assert.notEqual(drawn.targetWord, 'DABA');
      assert.ok(drawn.optimalDistance >= 2);
    }
  });

  it('deve avaliar qualidade completa do caminho e contar caminhos alternativos', () => {
    const graph = createFamiliarityGraph();
    const report = evaluateChallengeQuality(graph, 'CASA', 'LATA', 'facil');

    assert.equal(report.found, true);
    assert.equal(report.curationLayer, 'common_only');
    assert.equal(report.distance, 3);
    assert.equal(report.allPathWordsFamiliar, true);
    assert.ok(report.pathTiers.every((t) => t === 'common'));
    assert.ok(report.alternativePaths >= 1);
  });

  it('deve manter compatibilidade com validação de jogadas para palavras válidas menos comuns', () => {
    const graph = createFamiliarityGraph();
    const bfs = findShortestPath(graph, 'CASA', 'XAXA');
    assert.equal(bfs.found, true);
    assert.equal(bfs.distance, 2);
  });

  it('deve validar desafios personalizados bloqueando raras, iguais, tamanhos distintos, bloqueadas e caminhos acima do limite', () => {
    const graph = createFamiliarityGraph();
    graph.addWords([
      { canonical: 'XUXA', status: 'blocked' },
      { canonical: 'ZULU', status: 'approved', familiarityTier: 'common', frequencyRank: 3000 },
      // Cadeia longa (8 saltos) para testar EXCEEDS_MAX_JUMPS no Fácil (limite 7)
      { canonical: 'AAAA', status: 'approved', familiarityTier: 'common', frequencyRank: 100 },
      { canonical: 'BAAA', status: 'approved', familiarityTier: 'common', frequencyRank: 101 },
      { canonical: 'BBAA', status: 'approved', familiarityTier: 'common', frequencyRank: 102 },
      { canonical: 'BBBA', status: 'approved', familiarityTier: 'common', frequencyRank: 103 },
      { canonical: 'BBBB', status: 'approved', familiarityTier: 'common', frequencyRank: 104 },
      { canonical: 'CBBB', status: 'approved', familiarityTier: 'common', frequencyRank: 105 },
      { canonical: 'CCBB', status: 'approved', familiarityTier: 'common', frequencyRank: 106 },
      { canonical: 'CCCB', status: 'approved', familiarityTier: 'common', frequencyRank: 107 },
      { canonical: 'CCCC', status: 'approved', familiarityTier: 'common', frequencyRank: 108 },
    ]);
    const gen = new ChallengeGenerator(graph);

    const valid = gen.validateCustomChallenge('casa', 'lata', 'facil');
    assert.equal(valid.valid, true);
    if (valid.valid) {
      assert.equal(valid.startWord, 'CASA');
      assert.equal(valid.targetWord, 'LATA');
      assert.equal(valid.optimalDistance, 3);
      assert.ok(valid.qualityScore > 50);
    }

    const same = gen.validateCustomChallenge('CASA', 'casá', 'facil');
    assert.equal(same.valid, false);
    if (!same.valid) assert.equal(same.code, 'SAME_WORD');

    const diffLen = gen.validateCustomChallenge('CASAS', 'LATA', 'facil');
    assert.equal(diffLen.valid, false);
    if (!diffLen.valid) assert.equal(diffLen.code, 'INVALID_LENGTH');

    const blocked = gen.validateCustomChallenge('XUXA', 'LATA', 'facil');
    assert.equal(blocked.valid, false);
    if (!blocked.valid) assert.equal(blocked.code, 'WORD_BLOCKED');

    const notFound = gen.validateCustomChallenge('CASA', 'ZZZZ', 'facil');
    assert.equal(notFound.valid, false);
    if (!notFound.valid) assert.equal(notFound.code, 'WORD_NOT_FOUND');

    const rare = gen.validateCustomChallenge('CASA', 'CAXA', 'facil');
    assert.equal(rare.valid, false);
    if (!rare.valid) assert.equal(rare.code, 'WORD_TOO_RARE');

    const noPath = gen.validateCustomChallenge('CASA', 'ZULU', 'facil');
    assert.equal(noPath.valid, false);
    if (!noPath.valid) assert.equal(noPath.code, 'NO_PATH_FOUND');

    const tooLong = gen.validateCustomChallenge('AAAA', 'CCCC', 'facil');
    assert.equal(tooLong.valid, false);
    if (!tooLong.valid) assert.equal(tooLong.code, 'EXCEEDS_MAX_JUMPS');

    const auto = gen.drawAutoChallenge('facil', { seed: 7 });
    assert.ok(auto);
    assert.notEqual(auto.startWord, auto.targetWord);
    assert.ok(auto.optimalDistance >= 2 && auto.optimalDistance <= 7);
  });
});
