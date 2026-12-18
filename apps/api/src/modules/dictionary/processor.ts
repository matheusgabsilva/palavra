import { normalizeWord } from '@chegar/game-engine';
import type {
  DictionarySourceInput,
  DiscardReason,
  ImportStatistics,
  ProcessedWordEntry,
  SourceStats,
} from './types.js';

function createEmptyDiscardBreakdown(): Record<DiscardReason, number> {
  return {
    empty: 0,
    compound_space: 0,
    compound_hyphen: 0,
    abbreviation_dot: 0,
    apostrophe: 0,
    digits: 0,
    invalid_chars: 0,
    single_letter: 0,
  };
}

export type ClassificationResult =
  | { accepted: false; reason: DiscardReason }
  | {
      accepted: true;
      canonical: string;
      normalized: string;
      length: number;
      isProperNoun: boolean;
      status: 'approved' | 'blocked';
      blockReason: string | null;
    };

/**
 * Classifica e normaliza uma entrada bruta de dicionário sem descartar silenciosamente.
 */
export function classifyRawEntry(
  rawInput: string,
  blocklist: Set<string> = new Set()
): ClassificationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { accepted: false, reason: 'empty' };
  }
  if (/\s/.test(trimmed)) {
    return { accepted: false, reason: 'compound_space' };
  }
  if (trimmed.includes('-')) {
    return { accepted: false, reason: 'compound_hyphen' };
  }
  if (trimmed.includes('.')) {
    return { accepted: false, reason: 'abbreviation_dot' };
  }
  if (trimmed.includes("'") || trimmed.includes('’')) {
    return { accepted: false, reason: 'apostrophe' };
  }
  if (/\d/.test(trimmed)) {
    return { accepted: false, reason: 'digits' };
  }

  const normalized = normalizeWord(trimmed);
  if (!/^[A-Z]+$/.test(normalized)) {
    return { accepted: false, reason: 'invalid_chars' };
  }

  const canonical = trimmed.toLocaleUpperCase('pt-BR');
  const length = Array.from(normalized).length;

  if (length < 2) {
    return { accepted: false, reason: 'single_letter' };
  }

  // Detecta provável nome próprio quando a fonte original usa inicial maiúscula e não é toda maiúscula
  const firstChar = trimmed[0];
  const isProperNoun =
    firstChar === firstChar.toLocaleUpperCase('pt-BR') &&
    firstChar !== firstChar.toLocaleLowerCase('pt-BR') &&
    trimmed !== canonical;

  if (blocklist.has(normalized) || blocklist.has(canonical)) {
    return {
      accepted: true,
      canonical,
      normalized,
      length,
      isProperNoun,
      status: 'blocked',
      blockReason: 'editorial_blocklist',
    };
  }

  if (isProperNoun) {
    return {
      accepted: true,
      canonical,
      normalized,
      length,
      isProperNoun: true,
      status: 'blocked',
      blockReason: 'proper_noun_capitalized',
    };
  }

  return {
    accepted: true,
    canonical,
    normalized,
    length,
    isProperNoun: false,
    status: 'approved',
    blockReason: null,
  };
}

/**
 * Processa múltiplas fontes lexicais em ordem de prioridade, deduplicando por forma canônica
 * e preservando todas as origens em `sources`.
 */
export function processDictionarySources(
  inputs: DictionarySourceInput[],
  blocklist: Set<string> = new Set()
): { entries: ProcessedWordEntry[]; stats: ImportStatistics } {
  const entriesMap = new Map<string, ProcessedWordEntry>();
  const globalDiscard = createEmptyDiscardBreakdown();
  const sourcesSummary: SourceStats[] = [];

  let totalRawEntries = 0;
  let totalDuplicates = 0;
  let totalDiscarded = 0;

  for (const sourceInput of inputs) {
    const sourceDiscard = createEmptyDiscardBreakdown();
    let acceptedInSource = 0;
    let duplicatesWithinSource = 0;
    let duplicatesFromPreviousSources = 0;
    let discardedInSource = 0;

    for (const line of sourceInput.lines) {
      totalRawEntries++;
      const res = classifyRawEntry(line, blocklist);

      if (!res.accepted) {
        discardedInSource++;
        totalDiscarded++;
        sourceDiscard[res.reason]++;
        globalDiscard[res.reason]++;
        continue;
      }

      const existing = entriesMap.get(res.canonical);
      if (existing) {
        totalDuplicates++;
        if (existing.sources.includes(sourceInput.name)) {
          duplicatesWithinSource++;
        } else {
          duplicatesFromPreviousSources++;
          existing.sources.push(sourceInput.name);
        }
        // Se a ocorrência anterior foi bloqueada apenas por capitalização inicial,
        // mas a nova ocorrência veio em minúsculas (e não está na blocklist), desbloqueia.
        if (
          existing.blockReason === 'proper_noun_capitalized' &&
          !res.isProperNoun &&
          res.blockReason === null
        ) {
          existing.isProperNoun = false;
          existing.status = 'approved';
          existing.blockReason = null;
        }
        continue;
      }

      acceptedInSource++;
      entriesMap.set(res.canonical, {
        canonical: res.canonical,
        normalized: res.normalized,
        length: res.length,
        primarySource: sourceInput.name,
        sources: [sourceInput.name],
        sourceVersion: sourceInput.version,
        grammatical: null,
        frequency: null,
        status: res.status,
        blockReason: res.blockReason,
        isProperNoun: res.isProperNoun,
      });
    }

    sourcesSummary.push({
      source: sourceInput.name,
      version: sourceInput.version,
      rawLines: sourceInput.lines.length,
      accepted: acceptedInSource,
      duplicatesWithinSource,
      duplicatesFromPreviousSources,
      discarded: discardedInSource,
      discardBreakdown: sourceDiscard,
    });
  }

  const entries = Array.from(entriesMap.values());
  const lengthDistribution: Record<number, number> = {};
  let totalApproved = 0;
  let totalBlocked = 0;
  let totalPending = 0;

  for (const entry of entries) {
    lengthDistribution[entry.length] = (lengthDistribution[entry.length] ?? 0) + 1;
    if (entry.status === 'approved') totalApproved++;
    else if (entry.status === 'blocked') totalBlocked++;
    else totalPending++;
  }

  return {
    entries,
    stats: {
      totalRawEntries,
      totalUniqueWords: entries.length,
      totalApproved,
      totalBlocked,
      totalPending,
      totalDuplicates,
      totalDiscarded,
      discardBreakdown: globalDiscard,
      lengthDistribution,
      sourcesSummary,
    },
  };
}
