import crypto from 'node:crypto';
import {
  abandonGame,
  createGameState,
  restartGame,
  submitMove,
  undoMove,
  WordGraph,
  type DifficultyId,
  type GameState,
  type MoveValidationError,
} from '@chegar/game-engine';

export interface StoredGame {
  id: string;
  state: GameState;
  createdAt: string;
}

export interface PublicGameView {
  id: string;
  difficulty: DifficultyId;
  wordLength: number;
  maxJumps: number;
  startWord: string;
  targetWord: string;
  ladder: string[];
  jumpsUsed: number;
  status: GameState['status'];
  stars: number | null;
  // optimalDistance só é revelada após vitória ou derrota
  optimalDistance: number | null;
}

export interface MoveActionResult {
  accepted: boolean;
  game: PublicGameView;
  error?: MoveValidationError;
}

export interface GameStore {
  create(params: {
    difficulty: DifficultyId;
    startWord: string;
    targetWord: string;
    optimalDistance: number;
  }): Promise<PublicGameView>;
  get(id: string): Promise<PublicGameView | null>;
  move(id: string, word: string, graph: WordGraph): Promise<MoveActionResult | null>;
  undo(id: string): Promise<PublicGameView | null>;
  restart(id: string): Promise<PublicGameView | null>;
  abandon(id: string): Promise<PublicGameView | null>;
}

export function toPublicGameView(id: string, state: GameState): PublicGameView {
  const revealOptimal = state.status === 'won' || state.status === 'lost';
  return {
    id,
    difficulty: state.difficulty,
    wordLength: state.wordLength,
    maxJumps: state.maxJumps,
    startWord: state.startWord,
    targetWord: state.targetWord,
    ladder: state.ladder,
    jumpsUsed: state.jumpsUsed,
    status: state.status,
    stars: state.stars,
    optimalDistance: revealOptimal ? state.optimalDistance : null,
  };
}

export class InMemoryGameStore implements GameStore {
  private readonly games = new Map<string, StoredGame>();

  async create(params: {
    difficulty: DifficultyId;
    startWord: string;
    targetWord: string;
    optimalDistance: number;
  }): Promise<PublicGameView> {
    const id = crypto.randomUUID();
    const state = createGameState(params);
    const stored: StoredGame = {
      id,
      state,
      createdAt: new Date().toISOString(),
    };
    this.games.set(id, stored);
    return toPublicGameView(id, stored.state);
  }

  async get(id: string): Promise<PublicGameView | null> {
    const stored = this.games.get(id);
    return stored ? toPublicGameView(stored.id, stored.state) : null;
  }

  async move(id: string, word: string, graph: WordGraph): Promise<MoveActionResult | null> {
    const stored = this.games.get(id);
    if (!stored) return null;

    const result = submitMove(stored.state, word, graph);
    stored.state = result.state;
    return {
      accepted: result.accepted,
      game: toPublicGameView(stored.id, stored.state),
      error: result.accepted ? undefined : result.error,
    };
  }

  async undo(id: string): Promise<PublicGameView | null> {
    const stored = this.games.get(id);
    if (!stored) return null;
    stored.state = undoMove(stored.state);
    return toPublicGameView(stored.id, stored.state);
  }

  async restart(id: string): Promise<PublicGameView | null> {
    const stored = this.games.get(id);
    if (!stored) return null;
    stored.state = restartGame(stored.state);
    return toPublicGameView(stored.id, stored.state);
  }

  async abandon(id: string): Promise<PublicGameView | null> {
    const stored = this.games.get(id);
    if (!stored) return null;
    stored.state = abandonGame(stored.state);
    return toPublicGameView(stored.id, stored.state);
  }
}
