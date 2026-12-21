import type { DictionaryEntryInput, LexicalFamiliarityTier } from '../types.js';

/**
 * Normaliza uma palavra para comparação determinística:
 * remove diacríticos (NFD) e converte para maiúsculas A-Z.
 */
export function normalizeWord(input: string): string {
  return input
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/**
 * Verifica se a entrada contém apenas letras A-Z (após normalização de acentos).
 */
export function isOnlyLetters(input: string): boolean {
  const normalized = normalizeWord(input);
  return /^[A-Z]+$/.test(normalized);
}

/**
 * Conta quantas posições diferem entre duas palavras normalizadas de mesmo tamanho.
 */
export function countLetterDifferences(a: string, b: string): number {
  const normA = normalizeWord(a);
  const normB = normalizeWord(b);
  if (normA.length !== normB.length) {
    return -1;
  }
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    if (normA[i] !== normB[i]) {
      diff++;
    }
  }
  return diff;
}

/**
 * Grafo lexical otimizado por tamanho de palavra e buckets de padrões com curinga (*).
 * Construção O(N * L) e consulta de vizinhos O(L * grau_médio).
 */
export class WordGraph {
  private readonly approvedByLength = new Map<number, Map<string, string>>();
  private readonly bucketsByLength = new Map<number, Map<string, string[]>>();
  private readonly blockedWords = new Set<string>();
  private readonly familiarityByNormalized = new Map<string, LexicalFamiliarityTier>();
  private readonly frequencyRankByNormalized = new Map<string, number>();
  private totalApprovedCount = 0;

  constructor(entries: DictionaryEntryInput[] = []) {
    if (entries.length > 0) {
      this.addWords(entries);
    }
  }

  addWords(entries: DictionaryEntryInput[]): void {
    for (const entry of entries) {
      const normalized = entry.normalized ? normalizeWord(entry.normalized) : normalizeWord(entry.canonical);
      if (!/^[A-Z]+$/.test(normalized)) {
        continue;
      }

      if (entry.status === 'blocked' || entry.status === 'pending') {
        this.blockedWords.add(normalized);
        continue;
      }

      const len = normalized.length;
      let wordMap = this.approvedByLength.get(len);
      if (!wordMap) {
        wordMap = new Map<string, string>();
        this.approvedByLength.set(len, wordMap);
      }

      // Evita duplicar buckets se a forma normalizada já foi registrada
      if (wordMap.has(normalized)) {
        // Se uma variante acentuada posterior tiver familiaridade melhor ou ranking menor, preserva o melhor sinal
        if (entry.familiarityTier && !this.familiarityByNormalized.has(normalized)) {
          this.familiarityByNormalized.set(normalized, entry.familiarityTier);
        }
        if (
          typeof entry.frequencyRank === 'number' &&
          (!this.frequencyRankByNormalized.has(normalized) ||
            entry.frequencyRank < this.frequencyRankByNormalized.get(normalized)!)
        ) {
          this.frequencyRankByNormalized.set(normalized, entry.frequencyRank);
        }
        continue;
      }

      const canonical = entry.canonical.trim().toLocaleUpperCase('pt-BR');
      wordMap.set(normalized, canonical);
      this.totalApprovedCount++;

      if (entry.familiarityTier) {
        this.familiarityByNormalized.set(normalized, entry.familiarityTier);
      }
      if (typeof entry.frequencyRank === 'number') {
        this.frequencyRankByNormalized.set(normalized, entry.frequencyRank);
      }

      let buckets = this.bucketsByLength.get(len);
      if (!buckets) {
        buckets = new Map<string, string[]>();
        this.bucketsByLength.set(len, buckets);
      }

      for (let i = 0; i < len; i++) {
        const pattern = `${normalized.slice(0, i)}*${normalized.slice(i + 1)}`;
        let list = buckets.get(pattern);
        if (!list) {
          list = [];
          buckets.set(pattern, list);
        }
        list.push(normalized);
      }
    }
  }

  get size(): number {
    return this.totalApprovedCount;
  }

  hasFamiliarityData(): boolean {
    return this.familiarityByNormalized.size > 0;
  }

  getFamiliarity(word: string): LexicalFamiliarityTier | undefined {
    return this.familiarityByNormalized.get(normalizeWord(word));
  }

  getFrequencyRank(word: string): number | undefined {
    return this.frequencyRankByNormalized.get(normalizeWord(word));
  }

  getFamiliarityDistribution(): Record<LexicalFamiliarityTier, number> {
    const counts: Record<LexicalFamiliarityTier, number> = {
      common: 0,
      familiar: 0,
      uncommon: 0,
      rare: 0,
    };
    for (const tier of this.familiarityByNormalized.values()) {
      counts[tier]++;
    }
    return counts;
  }

  isBlocked(word: string): boolean {
    const norm = normalizeWord(word);
    return this.blockedWords.has(norm) && !this.hasWord(norm);
  }

  hasWord(word: string): boolean {
    const norm = normalizeWord(word);
    return this.approvedByLength.get(norm.length)?.has(norm) ?? false;
  }

  getCanonical(word: string): string | undefined {
    const norm = normalizeWord(word);
    return this.approvedByLength.get(norm.length)?.get(norm);
  }

  getWordsByLength(length: number): string[] {
    const map = this.approvedByLength.get(length);
    return map ? Array.from(map.keys()) : [];
  }

  /**
   * Retorna as chaves normalizadas vizinhas (exatamente 1 letra de diferença).
   */
  getNeighborsNormalized(word: string): string[] {
    const norm = normalizeWord(word);
    const len = norm.length;
    const buckets = this.bucketsByLength.get(len);
    if (!buckets || !this.hasWord(norm)) {
      return [];
    }

    const neighbors: string[] = [];
    const seen = new Set<string>([norm]);

    for (let i = 0; i < len; i++) {
      const pattern = `${norm.slice(0, i)}*${norm.slice(i + 1)}`;
      const candidates = buckets.get(pattern);
      if (!candidates) continue;

      for (const candidate of candidates) {
        if (!seen.has(candidate)) {
          seen.add(candidate);
          neighbors.push(candidate);
        }
      }
    }

    return neighbors;
  }

  /**
   * Retorna os vizinhos em forma canônica.
   */
  getNeighbors(word: string): string[] {
    return this.getNeighborsNormalized(word)
      .map((norm) => this.getCanonical(norm) ?? norm);
  }
}
