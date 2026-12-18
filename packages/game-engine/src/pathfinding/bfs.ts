import { normalizeWord, WordGraph } from '../graph/wordGraph.js';
import type { BfsResult } from '../types.js';

export interface BfsOptions {
  maxDepth?: number;
}

/**
 * Busca em largura (BFS) determinística para encontrar o menor caminho em saltos
 * entre duas palavras aprovadas no grafo lexical.
 */
export function findShortestPath(
  graph: WordGraph,
  startWord: string,
  targetWord: string,
  options: BfsOptions = {}
): BfsResult {
  const startNorm = normalizeWord(startWord);
  const targetNorm = normalizeWord(targetWord);

  if (
    startNorm.length === 0 ||
    startNorm.length !== targetNorm.length ||
    !graph.hasWord(startNorm) ||
    !graph.hasWord(targetNorm)
  ) {
    return { found: false, distance: -1, path: [], visitedCount: 0 };
  }

  const startCanonical = graph.getCanonical(startNorm) ?? startNorm;
  if (startNorm === targetNorm) {
    return { found: true, distance: 0, path: [startCanonical], visitedCount: 1 };
  }

  const maxDepth = options.maxDepth ?? Number.POSITIVE_INFINITY;
  const queue: string[] = [startNorm];
  const depthMap = new Map<string, number>([[startNorm, 0]]);
  const parentMap = new Map<string, string>();
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const currentDepth = depthMap.get(current)!;

    if (currentDepth >= maxDepth) {
      continue;
    }

    const neighbors = graph.getNeighborsNormalized(current);
    for (const neighbor of neighbors) {
      if (depthMap.has(neighbor)) {
        continue;
      }

      depthMap.set(neighbor, currentDepth + 1);
      parentMap.set(neighbor, current);

      if (neighbor === targetNorm) {
        const path: string[] = [];
        let cursor: string | undefined = targetNorm;
        while (cursor !== undefined) {
          path.push(graph.getCanonical(cursor) ?? cursor);
          cursor = parentMap.get(cursor);
        }
        path.reverse();

        return {
          found: true,
          distance: path.length - 1,
          path,
          visitedCount: depthMap.size,
        };
      }

      queue.push(neighbor);
    }
  }

  return {
    found: false,
    distance: -1,
    path: [],
    visitedCount: depthMap.size,
  };
}
