import { DIFFICULTIES } from '../config/difficulties.js';
import { normalizeWord, WordGraph } from '../graph/wordGraph.js';
import { validateMove } from '../validation/moveValidator.js';
import type { DifficultyId, GameState, MoveValidationError } from '../types.js';

export interface CreateGameOptions {
  difficulty: DifficultyId;
  startWord: string;
  targetWord: string;
  optimalDistance?: number | null;
  maxJumps?: number;
}

export function calculateStars(jumpsUsed: number, optimalDistance: number | null): number {
  if (optimalDistance === null || optimalDistance <= 0) {
    return 1;
  }
  if (jumpsUsed <= optimalDistance) {
    return 3;
  }
  if (jumpsUsed <= optimalDistance + 2) {
    return 2;
  }
  return 1;
}

export function createGameState(options: CreateGameOptions): GameState {
  const diffConfig = DIFFICULTIES[options.difficulty];
  const startCanonical = options.startWord.trim().toLocaleUpperCase('pt-BR');
  const targetCanonical = options.targetWord.trim().toLocaleUpperCase('pt-BR');

  return {
    difficulty: options.difficulty,
    wordLength: diffConfig.wordLength,
    maxJumps: options.maxJumps ?? diffConfig.maxJumps,
    startWord: startCanonical,
    targetWord: targetCanonical,
    optimalDistance: options.optimalDistance ?? null,
    ladder: [startCanonical],
    jumpsUsed: 0,
    status: 'active',
    stars: null,
  };
}

export type SubmitMoveResult =
  | { accepted: true; state: GameState }
  | { accepted: false; state: GameState; error: MoveValidationError };

export function submitMove(
  state: GameState,
  rawWord: string,
  graph: WordGraph
): SubmitMoveResult {
  const validation = validateMove(state, rawWord, graph);
  if (!validation.valid) {
    return { accepted: false, state, error: validation };
  }

  const nextLadder = [...state.ladder, validation.canonical];
  const nextJumpsUsed = nextLadder.length - 1;
  const reachedTarget = validation.normalized === normalizeWord(state.targetWord);

  if (reachedTarget) {
    return {
      accepted: true,
      state: {
        ...state,
        ladder: nextLadder,
        jumpsUsed: nextJumpsUsed,
        status: 'won',
        stars: calculateStars(nextJumpsUsed, state.optimalDistance),
      },
    };
  }

  const reachedLimit = nextJumpsUsed >= state.maxJumps;
  return {
    accepted: true,
    state: {
      ...state,
      ladder: nextLadder,
      jumpsUsed: nextJumpsUsed,
      status: reachedLimit ? 'lost' : 'active',
    },
  };
}

export function undoMove(state: GameState): GameState {
  if (state.status !== 'active' || state.ladder.length <= 1) {
    return state;
  }
  const nextLadder = state.ladder.slice(0, -1);
  return {
    ...state,
    ladder: nextLadder,
    jumpsUsed: nextLadder.length - 1,
  };
}

export function restartGame(state: GameState): GameState {
  return {
    ...state,
    ladder: [state.startWord],
    jumpsUsed: 0,
    status: 'active',
    stars: null,
  };
}

export function abandonGame(state: GameState): GameState {
  if (state.status !== 'active') {
    return state;
  }
  return {
    ...state,
    status: 'abandoned',
  };
}
