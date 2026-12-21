import fs from 'node:fs';
import path from 'node:path';
import {
  WordGraph,
  type DictionaryEntryInput,
  type LexicalFamiliarityTier,
} from '@chegar/game-engine';
import { classifyWordFamiliarity, loadFrequencyRankMap } from '../dictionary/familiarity.js';

export interface LexicalLoadMetrics {
  wordCount: number;
  loadTimeMs: number;
  familiarityDistribution?: Record<LexicalFamiliarityTier, number>;
}

/**
 * Carrega as palavras de 4 a 7 letras do dicionário consolidado uma única vez
 * para manter o WordGraph em memória durante o ciclo de vida da API,
 * enriquecendo cada entrada com sua classificação de familiaridade lexical.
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

  const freqMap = loadFrequencyRankMap(rootDir);
  const raw = fs.readFileSync(consolidatedPath, 'utf-8');
  const lines = raw.split('\n');
  const entries: DictionaryEntryInput[] = [];

  for (const line of lines) {
    if (!line) continue;
    const parsed = JSON.parse(line) as {
      canonical: string;
      normalized: string;
      length: number;
      sources?: string[];
      status: 'approved' | 'pending' | 'blocked';
    };
    if (parsed.length >= 4 && parsed.length <= 7) {
      const freqInfo = freqMap.get(parsed.normalized) ?? null;
      const frequencyRank = freqInfo ? freqInfo.rank : null;
      const familiarityTier =
        parsed.status === 'approved' && freqMap.size > 0
          ? classifyWordFamiliarity({
              frequencyRank,
              sourcesCount: parsed.sources?.length ?? 1,
            })
          : undefined;

      entries.push({
        canonical: parsed.canonical,
        normalized: parsed.normalized,
        status: parsed.status,
        familiarityTier,
        frequencyRank,
      });
    }
  }

  const graph = new WordGraph(entries);
  return {
    graph,
    metrics: {
      wordCount: graph.size,
      loadTimeMs: Number((performance.now() - t0).toFixed(2)),
      familiarityDistribution: graph.hasFamiliarityData()
        ? graph.getFamiliarityDistribution()
        : undefined,
    },
  };
}
