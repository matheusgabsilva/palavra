export type WordStatus = 'approved' | 'pending' | 'blocked';

export type DiscardReason =
  | 'empty'
  | 'compound_space'
  | 'compound_hyphen'
  | 'abbreviation_dot'
  | 'apostrophe'
  | 'digits'
  | 'invalid_chars'
  | 'single_letter';

export interface ProcessedWordEntry {
  canonical: string;
  normalized: string;
  length: number;
  primarySource: string;
  sources: string[];
  sourceVersion: string;
  grammatical: string | null;
  frequency: number | null;
  status: WordStatus;
  blockReason: string | null;
  isProperNoun: boolean;
}

export interface SourceStats {
  source: string;
  version: string;
  rawLines: number;
  accepted: number;
  duplicatesWithinSource: number;
  duplicatesFromPreviousSources: number;
  discarded: number;
  discardBreakdown: Record<DiscardReason, number>;
}

export interface ImportStatistics {
  totalRawEntries: number;
  totalUniqueWords: number;
  totalApproved: number;
  totalBlocked: number;
  totalPending: number;
  totalDuplicates: number;
  totalDiscarded: number;
  discardBreakdown: Record<DiscardReason, number>;
  lengthDistribution: Record<number, number>;
  sourcesSummary: SourceStats[];
}

export interface DictionarySourceInput {
  name: string;
  version: string;
  lines: string[];
}
