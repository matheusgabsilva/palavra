import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WordGraph, findShortestPath, type DictionaryEntryInput } from '../dist/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const consolidatedPath = path.resolve(
  __dirname,
  '../../../dictionary/processed/words-consolidated.jsonl'
);

describe('Game Engine — Desempenho com Dicionário Real', () => {
  it(
    'deve construir o grafo (4 a 7 letras) e executar buscas BFS rapidamente',
    { skip: !fs.existsSync(consolidatedPath) },
    () => {
      const raw = fs.readFileSync(consolidatedPath, 'utf-8');
      const lines = raw.split('\n').filter(Boolean);

      const entries: DictionaryEntryInput[] = [];
      for (const line of lines) {
        const parsed = JSON.parse(line) as {
          canonical: string;
          normalized: string;
          length: number;
          status: 'approved' | 'pending' | 'blocked';
        };
        if (parsed.length >= 4 && parsed.length <= 7) {
          entries.push({
            canonical: parsed.canonical,
            normalized: parsed.normalized,
            status: parsed.status,
          });
        }
      }

      const t0 = performance.now();
      const graph = new WordGraph(entries);
      const buildMs = performance.now() - t0;

      const t1 = performance.now();
      const bfs4a = findShortestPath(graph, 'LADO', 'FIGO');
      const bfs4aMs = performance.now() - t1;

      const t2 = performance.now();
      const bfs4b = findShortestPath(graph, 'CASA', 'SOPA');
      const bfs4bMs = performance.now() - t2;

      const t3 = performance.now();
      const bfs5 = findShortestPath(graph, 'CARRO', 'BARCO');
      const bfs5Ms = performance.now() - t3;

      const t4 = performance.now();
      const bfs6 = findShortestPath(graph, 'JANELA', 'CANETA');
      const bfs6Ms = performance.now() - t4;

      console.log(
        `[PERF] Palavras aprovadas (4-7 letras) no grafo: ${graph.size} | Construção: ${buildMs.toFixed(1)}ms\n` +
          `[PERF] BFS LADO->FIGO (4): ${bfs4aMs.toFixed(2)}ms (dist=${bfs4a.distance}, visitados=${bfs4a.visitedCount})\n` +
          `[PERF] BFS CASA->SOPA (4): ${bfs4bMs.toFixed(2)}ms (dist=${bfs4b.distance}, visitados=${bfs4b.visitedCount})\n` +
          `[PERF] BFS CARRO->BARCO (5): ${bfs5Ms.toFixed(2)}ms (dist=${bfs5.distance}, visitados=${bfs5.visitedCount})\n` +
          `[PERF] BFS JANELA->CANETA (6): ${bfs6Ms.toFixed(2)}ms (dist=${bfs6.distance}, visitados=${bfs6.visitedCount})`
      );

      assert.ok(graph.size > 50000);
      assert.ok(buildMs < 5000, `Construção demorou ${buildMs.toFixed(1)}ms`);
      assert.equal(bfs4a.found, true);
      assert.equal(bfs4b.found, true);
      assert.equal(bfs5.found, true);
      assert.equal(bfs6.found, true);
      assert.ok(bfs4aMs < 500);
      assert.ok(bfs4bMs < 500);
      assert.ok(bfs5Ms < 500);
      assert.ok(bfs6Ms < 500);
    }
  );
});
