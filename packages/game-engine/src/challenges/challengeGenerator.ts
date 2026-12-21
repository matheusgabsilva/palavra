import { DIFFICULTIES, DIFFICULTY_BALANCE } from '../config/difficulties.js';
import { isOnlyLetters, normalizeWord, WordGraph } from '../graph/wordGraph.js';
import { findShortestPath } from '../pathfinding/bfs.js';
import type { DifficultyId, LexicalFamiliarityTier } from '../types.js';

export type CurationLayer =
  | 'common_only'
  | 'common_and_familiar'
  | 'fallback_uncommon'
  | 'unfiltered';

export interface EligibleTarget {
  canonical: string;
  normalized: string;
  distance: number;
  familiarityTier?: LexicalFamiliarityTier;
  alternativePaths?: number;
  curationLayer?: CurationLayer;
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
  curationLayer?: CurationLayer;
  startTier?: LexicalFamiliarityTier;
  targetTier?: LexicalFamiliarityTier;
  alternativePaths?: number;
}

export interface ChallengeQualityReport {
  found: boolean;
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
  startTier?: LexicalFamiliarityTier;
  targetTier?: LexicalFamiliarityTier;
  curationLayer: CurationLayer;
  distance: number;
  path: string[];
  pathTiers: Array<LexicalFamiliarityTier | undefined>;
  allPathWordsFamiliar: boolean;
  alternativePaths: number;
  averageBranching: number;
  qualityScore: number;
}

export type CustomChallengeErrorCode =
  | StartWordValidationCode
  | 'SAME_WORD'
  | 'WORD_TOO_RARE'
  | 'NO_PATH_FOUND'
  | 'EXCEEDS_MAX_JUMPS';

export type CustomChallengeValidationResult =
  | {
      valid: true;
      difficulty: DifficultyId;
      wordLength: number;
      maxJumps: number;
      startWord: string;
      targetWord: string;
      optimalDistance: number;
      startTier?: LexicalFamiliarityTier;
      targetTier?: LexicalFamiliarityTier;
      qualityScore: number;
      message: string;
    }
  | {
      valid: false;
      code: CustomChallengeErrorCode;
      field: 'startWord' | 'targetWord' | 'pair';
      message: string;
    };

const TIER_COMMON_ONLY = new Set<LexicalFamiliarityTier>(['common']);
const TIER_COMMON_AND_FAMILIAR = new Set<LexicalFamiliarityTier>(['common', 'familiar']);
const TIER_UP_TO_UNCOMMON = new Set<LexicalFamiliarityTier>(['common', 'familiar', 'uncommon']);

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
 * Executa uma busca BFS limitada a `maxJumps` para listar destinos elegíveis.
 * Quando `allowedTiers` é informado em um grafo com metadados de familiaridade,
 * restringe todo o caminho (origem, intermediárias e destino) às camadas permitidas
 * e contabiliza caminhos alternativos mínimos no DAG.
 */
export function findEligibleTargets(
  graph: WordGraph,
  startWord: string,
  difficulty: DifficultyId,
  minDistance = 1,
  options: { allowedTiers?: Set<LexicalFamiliarityTier>; curationLayer?: CurationLayer } = {}
): EligibleTarget[] {
  const config = DIFFICULTIES[difficulty];
  const startNorm = normalizeWord(startWord);

  if (startNorm.length !== config.wordLength || !graph.hasWord(startNorm)) {
    return [];
  }

  const useTierFilter = Boolean(options.allowedTiers && graph.hasFamiliarityData());
  if (useTierFilter) {
    const startTier = graph.getFamiliarity(startNorm) ?? 'rare';
    if (!options.allowedTiers!.has(startTier)) {
      return [];
    }
  }

  const queue: string[] = [startNorm];
  const depthMap = new Map<string, number>([[startNorm, 0]]);
  const pathCountMap = new Map<string, number>([[startNorm, 1]]);
  const eligible: EligibleTarget[] = [];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const currentDepth = depthMap.get(current)!;
    const currentPaths = pathCountMap.get(current) ?? 1;

    if (currentDepth >= config.maxJumps) {
      continue;
    }

    const neighbors = graph.getNeighborsNormalized(current);
    for (const neighbor of neighbors) {
      if (useTierFilter) {
        const neighborTier = graph.getFamiliarity(neighbor) ?? 'rare';
        if (!options.allowedTiers!.has(neighborTier)) {
          continue;
        }
      }

      const existingDepth = depthMap.get(neighbor);
      const nextDepth = currentDepth + 1;

      if (existingDepth === nextDepth) {
        pathCountMap.set(neighbor, (pathCountMap.get(neighbor) ?? 0) + currentPaths);
        continue;
      }

      if (existingDepth !== undefined) {
        continue;
      }

      depthMap.set(neighbor, nextDepth);
      pathCountMap.set(neighbor, currentPaths);

      if (nextDepth >= minDistance && nextDepth <= config.maxJumps) {
        eligible.push({
          canonical: graph.getCanonical(neighbor) ?? neighbor,
          normalized: neighbor,
          distance: nextDepth,
          familiarityTier: graph.getFamiliarity(neighbor),
          alternativePaths: currentPaths,
          curationLayer: options.curationLayer,
        });
      }

      if (nextDepth < config.maxJumps) {
        queue.push(neighbor);
      }
    }
  }

  // Atualiza alternativePaths finais (caso outros pais na mesma profundidade tenham sido processados depois)
  for (const item of eligible) {
    item.alternativePaths = pathCountMap.get(item.normalized) ?? item.alternativePaths ?? 1;
  }

  return eligible;
}

/**
 * Seleciona destinos elegíveis por camadas de familiaridade lexical:
 * 1. Camada 1 (common_only): apenas palavras `common` em todo o caminho (preferindo distância >= 2).
 * 2. Camada 2 (common_and_familiar): palavras `common` e `familiar` em todo o caminho.
 * 3. Camada 3 (fallback_uncommon): inclui `uncommon` como ponte apenas se camadas 1 e 2 não encontrarem destinos.
 * 4. Camada 4 (unfiltered): grafo completo apenas se nenhuma camada anterior encontrar destinos.
 */
export function findCuratedTargets(
  graph: WordGraph,
  startWord: string,
  difficulty: DifficultyId,
  minDistance = 1
): { layer: CurationLayer; targets: EligibleTarget[] } {
  if (!graph.hasFamiliarityData()) {
    return {
      layer: 'unfiltered',
      targets: findEligibleTargets(graph, startWord, difficulty, minDistance, {
        curationLayer: 'unfiltered',
      }),
    };
  }

  const commonTargets = findEligibleTargets(graph, startWord, difficulty, minDistance, {
    allowedTiers: TIER_COMMON_ONLY,
    curationLayer: 'common_only',
  });
  if (commonTargets.some((t) => t.distance >= Math.max(2, minDistance))) {
    return { layer: 'common_only', targets: commonTargets };
  }

  const familiarTargets = findEligibleTargets(graph, startWord, difficulty, minDistance, {
    allowedTiers: TIER_COMMON_AND_FAMILIAR,
    curationLayer: 'common_and_familiar',
  });
  if (familiarTargets.length > 0) {
    return { layer: 'common_and_familiar', targets: familiarTargets };
  }

  if (commonTargets.length > 0) {
    return { layer: 'common_only', targets: commonTargets };
  }

  const uncommonTargets = findEligibleTargets(graph, startWord, difficulty, minDistance, {
    allowedTiers: TIER_UP_TO_UNCOMMON,
    curationLayer: 'fallback_uncommon',
  });
  if (uncommonTargets.length > 0) {
    return { layer: 'fallback_uncommon', targets: uncommonTargets };
  }

  return {
    layer: 'unfiltered',
    targets: findEligibleTargets(graph, startWord, difficulty, minDistance, {
      curationLayer: 'unfiltered',
    }),
  };
}

const TIER_WEIGHTS: Record<LexicalFamiliarityTier, number> = {
  common: 1.0,
  familiar: 0.75,
  uncommon: 0.35,
  rare: 0.0,
};

function computeChallengeQualityScore(params: {
  difficulty: DifficultyId;
  distance: number;
  pathTiers: Array<LexicalFamiliarityTier | undefined>;
  alternativePaths: number;
  averageBranching: number;
  hasFamiliarityData: boolean;
}): number {
  const { difficulty, distance, pathTiers, alternativePaths, averageBranching, hasFamiliarityData } =
    params;
  const maxJumps = DIFFICULTIES[difficulty].maxJumps;
  const balance = DIFFICULTY_BALANCE[difficulty];

  if (distance <= 0 || distance > maxJumps) {
    return 0;
  }

  // 1. Distância mínima calibrada (0..25)
  let distanceScore = 5;
  if (distance >= balance.preferredMinDistance && distance <= balance.preferredMaxDistance) {
    distanceScore = 25;
  } else if (
    distance >= balance.preferredMinDistance - 1 &&
    distance <= balance.preferredMaxDistance + 1
  ) {
    distanceScore = 15;
  }

  // 2. Familiaridade lexical ao longo do caminho (0..30)
  let familiarityScore = 30;
  let balanceScore = 10;
  if (hasFamiliarityData && pathTiers.length > 0) {
    const weights = pathTiers.map((t) => TIER_WEIGHTS[t ?? 'rare']);
    const avgWeight = weights.reduce((acc, w) => acc + w, 0) / weights.length;
    familiarityScore = Math.round(30 * avgWeight);

    // 5. Distribuição/equilíbrio ao longo do caminho (0..10)
    if (pathTiers.every((t) => t === 'common')) {
      balanceScore = 10;
    } else if (pathTiers.every((t) => t === 'common' || t === 'familiar')) {
      balanceScore = 8;
    } else if (pathTiers.every((t) => t !== 'rare')) {
      balanceScore = 4;
    } else {
      balanceScore = 0;
    }
  }

  // 3. Quantidade de caminhos alternativos (0..20)
  let altScore = 5;
  if (alternativePaths >= 4) altScore = 20;
  else if (alternativePaths === 3) altScore = 16;
  else if (alternativePaths === 2) altScore = 12;

  // 4. Opções válidas disponíveis durante o percurso (0..15)
  let branchingScore = 2;
  if (averageBranching >= 6) branchingScore = 15;
  else if (averageBranching >= 4) branchingScore = 12;
  else if (averageBranching >= 2) branchingScore = 8;
  else if (averageBranching >= 1) branchingScore = 4;

  return Math.min(100, distanceScore + familiarityScore + altScore + branchingScore + balanceScore);
}

/**
 * Avalia um par origem/destino retornando o menor caminho dentro da melhor camada
 * de familiaridade disponível, as classificações de cada palavra do caminho, ramificação média,
 * caminhos alternativos e pontuação determinística de qualidade (0..100).
 */
export function evaluateChallengeQuality(
  graph: WordGraph,
  startWord: string,
  targetWord: string,
  difficulty: DifficultyId
): ChallengeQualityReport {
  const config = DIFFICULTIES[difficulty];
  const startNorm = normalizeWord(startWord);
  const targetNorm = normalizeWord(targetWord);

  const emptyReport = (layer: CurationLayer): ChallengeQualityReport => ({
    found: false,
    difficulty,
    startWord: graph.getCanonical(startNorm) ?? startNorm,
    targetWord: graph.getCanonical(targetNorm) ?? targetNorm,
    startTier: graph.getFamiliarity(startNorm),
    targetTier: graph.getFamiliarity(targetNorm),
    curationLayer: layer,
    distance: -1,
    path: [],
    pathTiers: [],
    allPathWordsFamiliar: false,
    alternativePaths: 0,
    averageBranching: 0,
    qualityScore: 0,
  });

  if (
    startNorm.length !== config.wordLength ||
    targetNorm.length !== config.wordLength ||
    !graph.hasWord(startNorm) ||
    !graph.hasWord(targetNorm)
  ) {
    return emptyReport('unfiltered');
  }

  const layers: Array<{ layer: CurationLayer; allowedTiers?: Set<LexicalFamiliarityTier> }> =
    graph.hasFamiliarityData()
      ? [
          { layer: 'common_only', allowedTiers: TIER_COMMON_ONLY },
          { layer: 'common_and_familiar', allowedTiers: TIER_COMMON_AND_FAMILIAR },
          { layer: 'fallback_uncommon', allowedTiers: TIER_UP_TO_UNCOMMON },
          { layer: 'unfiltered' },
        ]
      : [{ layer: 'unfiltered' }];

  for (const { layer, allowedTiers } of layers) {
    const useTierFilter = Boolean(allowedTiers && graph.hasFamiliarityData());
    if (useTierFilter) {
      const sTier = graph.getFamiliarity(startNorm) ?? 'rare';
      const tTier = graph.getFamiliarity(targetNorm) ?? 'rare';
      if (!allowedTiers!.has(sTier) || !allowedTiers!.has(tTier)) {
        continue;
      }
    }

    const queue: string[] = [startNorm];
    const depthMap = new Map<string, number>([[startNorm, 0]]);
    const parentMap = new Map<string, string>();
    const pathCountMap = new Map<string, number>([[startNorm, 1]]);
    let head = 0;

    while (head < queue.length) {
      const current = queue[head++];
      const currentDepth = depthMap.get(current)!;
      const currentPaths = pathCountMap.get(current) ?? 1;

      if (currentDepth >= config.maxJumps) continue;

      for (const neighbor of graph.getNeighborsNormalized(current)) {
        if (useTierFilter) {
          const nTier = graph.getFamiliarity(neighbor) ?? 'rare';
          if (!allowedTiers!.has(nTier)) continue;
        }

        const existingDepth = depthMap.get(neighbor);
        const nextDepth = currentDepth + 1;

        if (existingDepth === nextDepth) {
          pathCountMap.set(neighbor, (pathCountMap.get(neighbor) ?? 0) + currentPaths);
          continue;
        }
        if (existingDepth !== undefined) continue;

        depthMap.set(neighbor, nextDepth);
        parentMap.set(neighbor, current);
        pathCountMap.set(neighbor, currentPaths);
        queue.push(neighbor);
      }
    }

    if (depthMap.has(targetNorm)) {
      const path: string[] = [];
      const pathTiers: Array<LexicalFamiliarityTier | undefined> = [];
      let cursor: string | undefined = targetNorm;
      while (cursor !== undefined) {
        path.push(graph.getCanonical(cursor) ?? cursor);
        pathTiers.push(graph.getFamiliarity(cursor));
        cursor = parentMap.get(cursor);
      }
      path.reverse();
      pathTiers.reverse();

      const allPathWordsFamiliar = pathTiers.every(
        (t) => t === 'common' || t === 'familiar'
      );
      const hasFamData = graph.hasFamiliarityData();
      let branchingSum = 0;
      for (const wordInPath of path) {
        const neighbors = graph.getNeighborsNormalized(wordInPath);
        if (hasFamData) {
          branchingSum += neighbors.filter((n) => {
            const tier = graph.getFamiliarity(n);
            return tier === 'common' || tier === 'familiar';
          }).length;
        } else {
          branchingSum += neighbors.length;
        }
      }
      const averageBranching = path.length > 0 ? Number((branchingSum / path.length).toFixed(2)) : 0;
      const altPaths = pathCountMap.get(targetNorm) ?? 1;
      const qualityScore = computeChallengeQualityScore({
        difficulty,
        distance: path.length - 1,
        pathTiers,
        alternativePaths: altPaths,
        averageBranching,
        hasFamiliarityData: hasFamData,
      });

      return {
        found: true,
        difficulty,
        startWord: graph.getCanonical(startNorm) ?? startNorm,
        targetWord: graph.getCanonical(targetNorm) ?? targetNorm,
        startTier: graph.getFamiliarity(startNorm),
        targetTier: graph.getFamiliarity(targetNorm),
        curationLayer: layer,
        distance: path.length - 1,
        path,
        pathTiers,
        allPathWordsFamiliar,
        alternativePaths: altPaths,
        averageBranching,
        qualityScore,
      };
    }
  }

  return emptyReport('unfiltered');
}

export class ChallengeGenerator {
  private readonly graph: WordGraph;
  private readonly cache = new Map<string, { layer: CurationLayer; targets: EligibleTarget[] }>();
  private readonly curatedStartCache = new Map<DifficultyId, string[]>();
  private readonly maxCacheSize: number;

  constructor(graph: WordGraph, maxCacheSize = 500) {
    this.graph = graph;
    this.maxCacheSize = maxCacheSize;
  }

  private validateSingleWordForCustom(
    rawWord: string,
    difficulty: DifficultyId,
    field: 'startWord' | 'targetWord'
  ):
    | { valid: true; canonical: string; normalized: string; tier?: LexicalFamiliarityTier }
    | { valid: false; code: CustomChallengeErrorCode; field: 'startWord' | 'targetWord'; message: string } {
    const config = DIFFICULTIES[difficulty];
    const trimmed = rawWord.trim();
    const label = field === 'startWord' ? 'palavra inicial' : 'palavra-alvo';

    if (!trimmed) {
      return {
        valid: false,
        code: 'EMPTY_WORD',
        field,
        message: `Digite a ${label}.`,
      };
    }

    if (!isOnlyLetters(trimmed)) {
      return {
        valid: false,
        code: 'INVALID_CHARACTERS',
        field,
        message: `A ${label} deve conter somente letras.`,
      };
    }

    const normalized = normalizeWord(trimmed);
    if (normalized.length !== config.wordLength) {
      return {
        valid: false,
        code: 'INVALID_LENGTH',
        field,
        message: `A ${label} precisa ter ${config.wordLength} letras para a dificuldade ${config.label}.`,
      };
    }

    if (this.graph.isBlocked(normalized)) {
      return {
        valid: false,
        code: 'WORD_BLOCKED',
        field,
        message: `A ${label} não é aceita no jogo.`,
      };
    }

    if (!this.graph.hasWord(normalized)) {
      return {
        valid: false,
        code: 'WORD_NOT_FOUND',
        field,
        message: `A ${label} não está no dicionário aprovado.`,
      };
    }

    const tier = this.graph.getFamiliarity(normalized);
    if (this.graph.hasFamiliarityData() && tier === 'rare') {
      return {
        valid: false,
        code: 'WORD_TOO_RARE',
        field,
        message: `A ${label} é muito rara para o modo convencional. Escolha uma palavra mais conhecida.`,
      };
    }

    return {
      valid: true,
      canonical: this.graph.getCanonical(normalized) ?? normalized,
      normalized,
      tier,
    };
  }

  /**
   * Valida um desafio personalizado (origem + destino escolhidos pelo jogador)
   * aplicando todas as regras do motor, familiaridade e existência de caminho dentro do limite.
   */
  validateCustomChallenge(
    rawStartWord: string,
    rawTargetWord: string,
    difficulty: DifficultyId
  ): CustomChallengeValidationResult {
    const config = DIFFICULTIES[difficulty];

    const startRes = this.validateSingleWordForCustom(rawStartWord, difficulty, 'startWord');
    if (!startRes.valid) {
      return startRes;
    }

    const targetRes = this.validateSingleWordForCustom(rawTargetWord, difficulty, 'targetWord');
    if (!targetRes.valid) {
      return targetRes;
    }

    if (startRes.normalized === targetRes.normalized) {
      return {
        valid: false,
        code: 'SAME_WORD',
        field: 'pair',
        message: 'A palavra inicial e a palavra-alvo não podem ser iguais.',
      };
    }

    const bfsWithinLimit = findShortestPath(
      this.graph,
      startRes.normalized,
      targetRes.normalized,
      { maxDepth: config.maxJumps }
    );

    if (!bfsWithinLimit.found) {
      const bfsUnlimited = findShortestPath(
        this.graph,
        startRes.normalized,
        targetRes.normalized
      );
      if (bfsUnlimited.found && bfsUnlimited.distance > config.maxJumps) {
        return {
          valid: false,
          code: 'EXCEEDS_MAX_JUMPS',
          field: 'pair',
          message: `O menor caminho entre essas palavras exige ${bfsUnlimited.distance} saltos, acima do limite de ${config.maxJumps} da dificuldade ${config.label}.`,
        };
      }

      return {
        valid: false,
        code: 'NO_PATH_FOUND',
        field: 'pair',
        message: `Não existe caminho válido entre ${startRes.canonical} e ${targetRes.canonical} no dicionário.`,
      };
    }

    const quality = evaluateChallengeQuality(
      this.graph,
      startRes.normalized,
      targetRes.normalized,
      difficulty
    );

    return {
      valid: true,
      difficulty,
      wordLength: config.wordLength,
      maxJumps: config.maxJumps,
      startWord: startRes.canonical,
      targetWord: targetRes.canonical,
      optimalDistance: bfsWithinLimit.distance,
      startTier: startRes.tier,
      targetTier: targetRes.tier,
      qualityScore: quality.qualityScore,
      message: 'Desafio personalizado válido! Pronto para iniciar.',
    };
  }

  /**
   * Retorna palavras iniciais estatisticamente otimizadas a partir do grafo real
   * (priorizando palavras `common` em componentes conexos familiares com maior variedade de destinos).
   */
  getCuratedStartWords(difficulty: DifficultyId, limit = 100): string[] {
    const cached = this.curatedStartCache.get(difficulty);
    if (cached) {
      return cached.slice(0, limit);
    }

    const config = DIFFICULTIES[difficulty];
    const balance = DIFFICULTY_BALANCE[difficulty];
    const allWords = this.graph.getWordsByLength(config.wordLength);
    const candidates = this.graph.hasFamiliarityData()
      ? allWords.filter((w) => this.graph.getFamiliarity(w) === 'common')
      : allWords;

    const scored: Array<{ canonical: string; score: number; isFamiliarLayer: boolean }> = [];

    for (const norm of candidates) {
      const { layer, targets } = this.getOrComputeEligible(norm, difficulty);
      if (targets.length === 0) continue;

      const inWindow = targets.filter(
        (t) =>
          t.distance >= balance.preferredMinDistance &&
          t.distance <= balance.preferredMaxDistance &&
          (t.familiarityTier === 'common' || t.familiarityTier === 'familiar' || !t.familiarityTier)
      );
      if (inWindow.length === 0) continue;

      const isFamiliarLayer = layer === 'common_only' || layer === 'common_and_familiar';
      const layerBonus =
        layer === 'common_only' ? 1000 : layer === 'common_and_familiar' ? 500 : 0;
      const altCount = inWindow.filter((t) => (t.alternativePaths ?? 1) >= 2).length;
      scored.push({
        canonical: this.graph.getCanonical(norm) ?? norm,
        score: layerBonus + inWindow.length * 2 + altCount,
        isFamiliarLayer,
      });
    }

    const familiarOnly = scored.filter((s) => s.isFamiliarLayer);
    const finalPool = familiarOnly.length > 0 ? familiarOnly : scored;
    finalPool.sort((a, b) => b.score - a.score);
    const result = finalPool.map((s) => s.canonical);
    this.curatedStartCache.set(difficulty, result);
    return result.slice(0, limit);
  }

  drawAutoChallenge(
    difficulty: DifficultyId,
    options: { seed?: number; previousStart?: string; previousTarget?: string } = {}
  ): DrawnChallenge | null {
    const starts = this.getCuratedStartWords(difficulty, 80);
    if (starts.length === 0) return null;

    const prevStartNorm = options.previousStart ? normalizeWord(options.previousStart) : null;
    const pool =
      prevStartNorm && starts.length > 1
        ? starts.filter((s) => normalizeWord(s) !== prevStartNorm)
        : starts;

    const rng = options.seed !== undefined ? createSeededRng(options.seed) : Math.random;
    const chosenStart = pool[Math.floor(rng() * pool.length)];
    return this.drawTarget(chosenStart, difficulty, {
      previousTarget: options.previousTarget,
      seed: options.seed,
    });
  }

  private getOrComputeEligible(
    startNorm: string,
    difficulty: DifficultyId
  ): { layer: CurationLayer; targets: EligibleTarget[] } {
    const key = `${difficulty}:${startNorm}`;
    const cached = this.cache.get(key);
    if (cached) {
      // Atualiza posição LRU
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }

    const curated = findCuratedTargets(this.graph, startNorm, difficulty, 1);
    if (this.cache.size >= this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, curated);
    return curated;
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

    const { targets: eligible } = this.getOrComputeEligible(normalized, difficulty);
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
    options: { previousTarget?: string; seed?: number; minDistance?: number } = {}
  ): DrawnChallenge | null {
    const validation = this.validateStartWord(rawStartWord, difficulty);
    if (!validation.valid) {
      return null;
    }

    const { layer, targets: eligible } = this.getOrComputeEligible(validation.normalized, difficulty);
    if (eligible.length === 0) {
      return null;
    }

    const prevNorm = options.previousTarget ? normalizeWord(options.previousTarget) : null;
    let pool =
      prevNorm && eligible.length > 1
        ? eligible.filter((t) => t.normalized !== prevNorm)
        : eligible;

    // Quando o grafo possui metadados de familiaridade, aplica recalibração por dificuldade
    // (janela de distância ideal, prioridade common > familiar > uncommon e caminhos alternativos).
    if (this.graph.hasFamiliarityData()) {
      const balance = DIFFICULTY_BALANCE[difficulty];
      const minDist = options.minDistance ?? balance.preferredMinDistance;
      const distWindow = pool.filter(
        (t) => t.distance >= minDist && t.distance <= balance.preferredMaxDistance
      );
      if (distWindow.length > 0) {
        pool = distWindow;
      } else {
        const distFiltered = pool.filter((t) => t.distance >= minDist);
        if (distFiltered.length > 0) {
          pool = distFiltered;
        }
      }

      const commonPool = pool.filter((t) => t.familiarityTier === 'common');
      if (commonPool.length > 0) {
        pool = commonPool;
      } else {
        const familiarPool = pool.filter((t) => t.familiarityTier === 'familiar');
        if (familiarPool.length > 0) {
          pool = familiarPool;
        } else {
          const uncommonPool = pool.filter((t) => t.familiarityTier === 'uncommon');
          if (uncommonPool.length > 0) {
            pool = uncommonPool;
          }
        }
      }

      const multiPathPool = pool.filter(
        (t) => (t.alternativePaths ?? 1) >= balance.minAlternativePaths
      );
      if (multiPathPool.length >= 3) {
        pool = multiPathPool;
      }
    }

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
      curationLayer: chosen.curationLayer ?? layer,
      startTier: this.graph.getFamiliarity(validation.normalized),
      targetTier: chosen.familiarityTier,
      alternativePaths: chosen.alternativePaths,
    };
  }
}
