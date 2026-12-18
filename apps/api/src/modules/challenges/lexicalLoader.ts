import fs from 'node:fs';
import path from 'node:path';
import { WordGraph, type DictionaryEntryInput } from '@chegar/game-engine';

export interface LexicalLoadMetrics {
  wordCount: number;
  loadTimeMs: number;
}

/**
 * Carrega as palavras de 4 a 7 letras do dicionário consolidado uma única vez
 * para manter o WordGraph em memória durante o ciclo de vida da API.
 */
export function loadWordGraphFromConsolidated(rootDir: string): {
  graph: WordGraph;
  metrics: LexicalLoadMetrics;
} {
  const t0 = performance.now();
  const consolidatedPath = path.join(
    rootDir,
    'dictionary',
    'processed',
    'words-consolidated.jsonl'
  );

  if (!fs.existsSync(consolidatedPath)) {
    return {
      graph: new WordGraph([]),
      metrics: { wordCount: 0, loadTimeMs: performance.now() - t0 },
    };
  }

  const raw = fs.readFileSync(consolidatedPath, 'utf-8');
  const lines = raw.split('\n');
  const entries: DictionaryEntryInput[] = [];

  for (const line of lines) {
    if (!line) continue;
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

  const graph = new WordGraph(entries);
  return {
    graph,
    metrics: {
      wordCount: graph.size,
      loadTimeMs: Number((performance.now() - t0).toFixed(2)),
    },
  };
}
