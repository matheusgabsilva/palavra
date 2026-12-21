import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChallengeGenerator, findShortestPath } from '@chegar/game-engine';
import { classifyWordFamiliarity } from '../src/modules/dictionary/familiarity.js';
import { loadWordGraphFromConsolidated } from '../src/modules/challenges/lexicalLoader.js';
import { buildApp } from '../src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

describe('Familiaridade Lexical e Integração com Dicionário Real (Fase 9)', () => {
  it('deve classificar corretamente as quatro camadas de familiaridade', () => {
    assert.equal(classifyWordFamiliarity({ frequencyRank: 95, sourcesCount: 2 }), 'common');
    assert.equal(classifyWordFamiliarity({ frequencyRank: 12000, sourcesCount: 1 }), 'common');
    assert.equal(classifyWordFamiliarity({ frequencyRank: 15010, sourcesCount: 1 }), 'familiar');
    assert.equal(classifyWordFamiliarity({ frequencyRank: 35000, sourcesCount: 1 }), 'familiar');
    assert.equal(classifyWordFamiliarity({ frequencyRank: 42000, sourcesCount: 1 }), 'uncommon');
    assert.equal(classifyWordFamiliarity({ frequencyRank: null, sourcesCount: 2 }), 'uncommon');
    assert.equal(classifyWordFamiliarity({ frequencyRank: null, sourcesCount: 1 }), 'rare');
  });

  it('deve carregar dicionário real com metadados de familiaridade, reconhecer verbos comuns e evitar DIPSO', async () => {
    const { graph, metrics } = loadWordGraphFromConsolidated(rootDir);
    assert.ok(metrics.wordCount > 80000);
    assert.equal(graph.hasFamiliarityData(), true);
    assert.ok(metrics.familiarityDistribution);

    // Palavras cotidianas e raras de referência
    assert.equal(graph.getFamiliarity('CASA'), 'common');
    assert.equal(graph.getFamiliarity('CARRO'), 'common');
    assert.equal(graph.getFamiliarity('JANELA'), 'common');
    assert.equal(graph.getFamiliarity('DIPSO'), 'rare');

    // Verbos conjugados comuns devem existir e ser classificados como common/familiar
    const verbs = ['SOMO', 'SOME', 'COME', 'LIGO', 'FALO', 'CANTO', 'ANDA', 'BEBE', 'DORME', 'CORRE'];
    for (const verb of verbs) {
      assert.equal(graph.hasWord(verb), true, `Verbo ${verb} deve estar aprovado no grafo`);
      const tier = graph.getFamiliarity(verb);
      assert.ok(
        tier === 'common' || tier === 'familiar',
        `Verbo ${verb} deve ser common ou familiar, mas foi ${tier}`
      );
    }

    // BFS real preservado
    const bfs = findShortestPath(graph, 'LADO', 'FIGO');
    assert.equal(bfs.found, true);

    // Sorteios via ChallengeGenerator e API nunca devem retornar destino rare
    const gen = new ChallengeGenerator(graph);
    const app = await buildApp({ graph });

    const sampleStarts: Array<{ word: string; difficulty: 'facil' | 'medio' | 'dificil' }> = [
      { word: 'CASA', difficulty: 'facil' },
      { word: 'LADO', difficulty: 'facil' },
      { word: 'CARRO', difficulty: 'medio' },
      { word: 'CANTO', difficulty: 'medio' },
      { word: 'JANELA', difficulty: 'dificil' },
    ];

    for (const { word, difficulty } of sampleStarts) {
      for (let seed = 1; seed <= 10; seed++) {
        const drawn = gen.drawTarget(word, difficulty, { seed });
        assert.ok(drawn, `Deve sortear destino para ${word}`);
        assert.ok(
          drawn.targetTier === 'common' || drawn.targetTier === 'familiar',
          `Destino ${drawn.targetWord} de ${word} deve ser common/familiar (foi ${drawn.targetTier})`
        );
        assert.notEqual(drawn.targetWord, 'DIPSO');
      }

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/challenges/draw',
        payload: { startWord: word, difficulty, seed: 42 },
      });
      assert.equal(res.statusCode, 200);
      const targetTier = graph.getFamiliarity(res.json().targetWord);
      assert.ok(targetTier === 'common' || targetTier === 'familiar');
    }

    await app.close();
  });
});
