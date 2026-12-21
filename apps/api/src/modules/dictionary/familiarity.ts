import fs from 'node:fs';
import path from 'node:path';
import { normalizeWord, type LexicalFamiliarityTier } from '@chegar/game-engine';

/**
 * Limiares documentados e verificáveis baseados no corpus OpenSubtitles pt-BR
 * (hermitdave/FrequencyWords 2018 pt_br_50k.txt, CC BY-SA 4.0) e no consenso
 * entre fontes lexicais do projeto (pythonprobr-palavras + ime-usp-br-utf8).
 */
export const FAMILIARITY_THRESHOLDS = {
  COMMON_MAX_RANK: 12_000,
  FAMILIAR_MAX_RANK: 35_000,
  UNCOMMON_MAX_RANK: 50_000,
} as const;

export interface FrequencyInfo {
  rank: number;
  count: number;
}

/**
 * Carrega o mapa de frequência normalizado a partir de `pt_br_50k.txt`.
 * Quando múltiplas formas acentuadas normalizam para a mesma chave (ex.: BEBÊ/BEBE),
 * preserva o menor rank (maior frequência) e soma as ocorrências.
 */
export function loadFrequencyRankMap(rootDir: string): Map<string, FrequencyInfo> {
  const freqPath = path.join(rootDir, 'dictionary', 'source', 'frequency-words', 'pt_br_50k.txt');
  const freqMap = new Map<string, FrequencyInfo>();

  if (!fs.existsSync(freqPath)) {
    return freqMap;
  }

  const content = fs.readFileSync(freqPath, 'utf-8');
  const lines = content.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line) continue;

    const parts = line.split(/\s+/);
    const rawWord = parts[0];
    const count = Number(parts[1] ?? 0) || 0;
    if (!rawWord) continue;

    const normalized = normalizeWord(rawWord);
    if (!/^[A-Z]+$/.test(normalized)) continue;

    const rank = idx + 1;
    const existing = freqMap.get(normalized);
    if (!existing) {
      freqMap.set(normalized, { rank, count });
    } else {
      existing.count += count;
      if (rank < existing.rank) {
        existing.rank = rank;
      }
    }
  }

  return freqMap;
}

export interface ClassifyFamiliarityInput {
  frequencyRank: number | null;
  sourcesCount: number;
}

/**
 * Classifica a familiaridade lexical de uma palavra independentemente da validade no dicionário:
 * - common: rank <= 12.000 no corpus pt-BR (uso cotidiano muito frequente)
 * - familiar: 12.001 <= rank <= 35.000 no corpus pt-BR (conhecida, menor frequência)
 * - uncommon: 35.001 <= rank <= 50.000 ou presente em >= 2 fontes lexicais do projeto
 * - rare: ausente do top 50.000 pt-BR e presente em apenas 1 fonte lexical
 */
export function classifyWordFamiliarity(input: ClassifyFamiliarityInput): LexicalFamiliarityTier {
  const { frequencyRank, sourcesCount } = input;

  if (frequencyRank !== null && frequencyRank <= FAMILIARITY_THRESHOLDS.COMMON_MAX_RANK) {
    return 'common';
  }
  if (frequencyRank !== null && frequencyRank <= FAMILIARITY_THRESHOLDS.FAMILIAR_MAX_RANK) {
    return 'familiar';
  }
  if (
    (frequencyRank !== null && frequencyRank <= FAMILIARITY_THRESHOLDS.UNCOMMON_MAX_RANK) ||
    sourcesCount >= 2
  ) {
    return 'uncommon';
  }
  return 'rare';
}
