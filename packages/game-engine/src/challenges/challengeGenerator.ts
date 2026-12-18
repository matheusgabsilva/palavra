import { DIFFICULTIES } from '../config/difficulties.js';
import { isOnlyLetters, normalizeWord, WordGraph } from '../graph/wordGraph.js';
import type { DifficultyId } from '../types.js';

export interface EligibleTarget {
  canonical: string;
  normalized: string;
  distance: number;
}

export type StartWordValidationCode =
  | 'EMPTY_WORD'
  | 'INVALID_CHARACTERS'
  | 'INVALID_LENGTH'
  | 'WORD_BLOCKED'
  | 'WORD_NOT_FOUND'
  | 'NO_ELIGIBLE_TARGETS';

export type StartWordValidationResult =
  | {
      valid: true;
      canonical: string;
      normalized: string;
      difficulty: DifficultyId;
      wordLength: number;
      maxJumps: number;
      eligibleCount: number;
      message: string;
    }
  | {
      valid: false;
      code: StartWordValidationCode;
      message: string;
    };

export interface DrawnChallenge {
  difficulty: DifficultyId;
  wordLength: number;
  maxJumps: number;
  startWord: string;
  targetWord: string;
  optimalDistance: number;
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Executa uma única busca BFS limitada a `maxJumps` para listar todos os destinos
 * elegíveis (mesmo tamanho, diferentes da origem, distância entre minDistance e maxJumps).
 */
export function findEligibleTargets(
  graph: WordGraph,
  startWord: string,
  difficulty: DifficultyId,
  minDistance = 1
): EligibleTarget[] {
  const config = DIFFICULTIES[difficulty];
  const startNorm = normalizeWord(startWord);

  if (startNorm.length !== config.wordLength || !graph.hasWord(startNorm)) {
    return [];
  }

  const queue: string[] = [startNorm];
  const depthMap = new Map<string, number>([[startNorm, 0]]);
  const eligible: EligibleTarget[] = [];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const currentDepth = depthMap.get(current)!;

    if (currentDepth >= config.maxJumps) {
      continue;
    }

    const neighbors = graph.getNeighborsNormalized(current);
    for (const neighbor of neighbors) {
      if (depthMap.has(neighbor)) {
        continue;
      }
      const nextDepth = currentDepth + 1;
      depthMap.set(neighbor, nextDepth);

      if (nextDepth >= minDistance && nextDepth <= config.maxJumps) {
        eligible.push({
          canonical: graph.getCanonical(neighbor) ?? neighbor,
          normalized: neighbor,
          distance: nextDepth,
        });
      }

      if (nextDepth < config.maxJumps) {
        queue.push(neighbor);
      }
    }
  }

  return eligible;
}

export class ChallengeGenerator {
  private readonly graph: WordGraph;
  private readonly cache = new Map<string, EligibleTarget[]>();
  private readonly maxCacheSize: number;

  constructor(graph: WordGraph, maxCacheSize = 500) {
    this.graph = graph;
    this.maxCacheSize = maxCacheSize;
  }

  private getOrComputeEligible(startNorm: string, difficulty: DifficultyId): EligibleTarget[] {
    const key = `${difficulty}:${startNorm}`;
    const cached = this.cache.get(key);
    if (cached) {
      // Atualiza posição LRU
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }

    const eligible = findEligibleTargets(this.graph, startNorm, difficulty, 1);
    if (this.cache.size >= this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, eligible);
    return eligible;
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  validateStartWord(rawWord: string, difficulty: DifficultyId): StartWordValidationResult {
    const config = DIFFICULTIES[difficulty];
    const trimmed = rawWord.trim();

    if (!trimmed) {
      return {
        valid: false,
        code: 'EMPTY_WORD',
        message: 'Digite uma palavra.',
      };
    }

    if (!isOnlyLetters(trimmed)) {
      return {
        valid: false,
        code: 'INVALID_CHARACTERS',
        message: 'Utilize somente letras.',
      };
    }

    const normalized = normalizeWord(trimmed);
    if (normalized.length !== config.wordLength) {
      return {
        valid: false,
        code: 'INVALID_LENGTH',
        message: `A palavra precisa ter ${config.wordLength} letras para esta dificuldade.`,
      };
    }

    if (this.graph.isBlocked(normalized)) {
      return {
        valid: false,
        code: 'WORD_BLOCKED',
        message: 'Essa palavra não é aceita no jogo.',
      };
    }

    if (!this.graph.hasWord(normalized)) {
      return {
        valid: false,
        code: 'WORD_NOT_FOUND',
        message: 'Essa palavra não está no dicionário do jogo.',
      };
    }

    const eligible = this.getOrComputeEligible(normalized, difficulty);
    if (eligible.length === 0) {
      return {
        valid: false,
        code: 'NO_ELIGIBLE_TARGETS',
        message:
          'Essa palavra é válida, mas não encontramos desafios compatíveis com esta dificuldade. Experimente outra palavra.',
      };
    }

    return {
      valid: true,
      canonical: this.graph.getCanonical(normalized) ?? normalized,
      normalized,
      difficulty,
      wordLength: config.wordLength,
      maxJumps: config.maxJumps,
      eligibleCount: eligible.length,
      message: 'Palavra aceita! Agora você pode sortear o destino.',
    };
  }

  drawTarget(
    rawStartWord: string,
    difficulty: DifficultyId,
    options: { previousTarget?: string; seed?: number } = {}
  ): DrawnChallenge | null {
    const validation = this.validateStartWord(rawStartWord, difficulty);
    if (!validation.valid) {
      return null;
    }

    const eligible = this.getOrComputeEligible(validation.normalized, difficulty);
    if (eligible.length === 0) {
      return null;
    }

    const prevNorm = options.previousTarget ? normalizeWord(options.previousTarget) : null;
    const pool =
      prevNorm && eligible.length > 1
        ? eligible.filter((t) => t.normalized !== prevNorm)
        : eligible;

    const rng = options.seed !== undefined ? createSeededRng(options.seed) : Math.random;
    const index = Math.floor(rng() * pool.length);
    const chosen = pool[index];

    return {
      difficulty,
      wordLength: validation.wordLength,
      maxJumps: validation.maxJumps,
      startWord: validation.canonical,
      targetWord: chosen.canonical,
      optimalDistance: chosen.distance,
    };
  }
}
