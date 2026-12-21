export type DifficultyId = 'facil' | 'medio' | 'dificil' | 'expert';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  wordLength: number;
  maxJumps: number;
  description: string;
}

export type LexicalFamiliarityTier = 'common' | 'familiar' | 'uncommon' | 'rare';

export interface DictionaryEntryInput {
  canonical: string;
  normalized?: string;
  status?: 'approved' | 'pending' | 'blocked';
  familiarityTier?: LexicalFamiliarityTier;
  frequencyRank?: number | null;
}

export type MoveErrorCode =
  | 'GAME_NOT_ACTIVE'
  | 'MAX_JUMPS_REACHED'
  | 'EMPTY_WORD'
  | 'INVALID_CHARACTERS'
  | 'INVALID_LENGTH'
  | 'SAME_WORD'
  | 'INVALID_LETTER_DIFF'
  | 'WORD_BLOCKED'
  | 'WORD_NOT_FOUND'
  | 'WORD_REPEATED';

export interface MoveValidationError {
  valid: false;
  code: MoveErrorCode;
  message: string;
}

export interface MoveValidationSuccess {
  valid: true;
  canonical: string;
  normalized: string;
}

export type MoveValidationResult = MoveValidationSuccess | MoveValidationError;

export interface BfsResult {
  found: boolean;
  distance: number;
  path: string[];
  visitedCount: number;
}

export type GameStatus = 'active' | 'won' | 'lost' | 'abandoned';

export interface GameState {
  difficulty: DifficultyId;
  wordLength: number;
  maxJumps: number;
  startWord: string;
  targetWord: string;
  optimalDistance: number | null;
  ladder: string[];
  jumpsUsed: number;
  status: GameStatus;
  stars: number | null;
}
