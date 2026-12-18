import { PrismaClient } from '@prisma/client';
import {
  abandonGame,
  createGameState,
  DIFFICULTIES,
  restartGame,
  submitMove,
  undoMove,
  WordGraph,
  type DifficultyId,
  type GameState,
} from '@chegar/game-engine';
import {
  toPublicGameView,
  type GameStore,
  type MoveActionResult,
  type PublicGameView,
} from './gameStore.js';

function hydrateGameState(record: {
  status: string;
  jumpsUsed: number;
  stars: number | null;
  challenge: {
    difficulty: string;
    startWord: string;
    targetWord: string;
    optimalDistance: number;
    maxJumps: number;
  };
  moves: Array<{ stepOrder: number; word: string }>;
}): GameState {
  const difficulty = record.challenge.difficulty as DifficultyId;
  const wordLength = DIFFICULTIES[difficulty]?.wordLength ?? record.challenge.startWord.length;
  const orderedMoves = [...record.moves].sort((a, b) => a.stepOrder - b.stepOrder);
  const ladder =
    orderedMoves.length > 0
      ? orderedMoves.map((m) => m.word)
      : [record.challenge.startWord];

  return {
    difficulty,
    wordLength,
    maxJumps: record.challenge.maxJumps,
    startWord: record.challenge.startWord,
    targetWord: record.challenge.targetWord,
    optimalDistance: record.challenge.optimalDistance,
    ladder,
    jumpsUsed: record.jumpsUsed,
    status: record.status as GameState['status'],
    stars: record.stars,
  };
}

export class PrismaGameStore implements GameStore {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  async create(params: {
    difficulty: DifficultyId;
    startWord: string;
    targetWord: string;
    optimalDistance: number;
  }): Promise<PublicGameView> {
    const initialState = createGameState(params);

    const created = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.challenge.create({
        data: {
          difficulty: initialState.difficulty,
          startWord: initialState.startWord,
          targetWord: initialState.targetWord,
          optimalDistance: params.optimalDistance,
          maxJumps: initialState.maxJumps,
        },
      });

      const game = await tx.game.create({
        data: {
          challengeId: challenge.id,
          status: initialState.status,
          jumpsUsed: 0,
          stars: null,
          moves: {
            create: {
              stepOrder: 0,
              word: initialState.startWord,
            },
          },
        },
        include: {
          challenge: true,
          moves: true,
        },
      });

      return game;
    });

    return toPublicGameView(created.id, hydrateGameState(created));
  }

  async get(id: string): Promise<PublicGameView | null> {
    const found = await this.prisma.game.findUnique({
      where: { id },
      include: {
        challenge: true,
        moves: { orderBy: { stepOrder: 'asc' } },
      },
    });
    if (!found) return null;
    return toPublicGameView(found.id, hydrateGameState(found));
  }

  async move(id: string, word: string, graph: WordGraph): Promise<MoveActionResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.game.findUnique({
        where: { id },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });
      if (!found) return null;

      const currentState = hydrateGameState(found);
      const result = submitMove(currentState, word, graph);

      if (!result.accepted) {
        return {
          accepted: false,
          game: toPublicGameView(found.id, currentState),
          error: result.error,
        };
      }

      const nextStepOrder = result.state.ladder.length - 1;
      const newWord = result.state.ladder[nextStepOrder];
      const finished = result.state.status === 'won' || result.state.status === 'lost';

      const updated = await tx.game.update({
        where: { id },
        data: {
          jumpsUsed: result.state.jumpsUsed,
          status: result.state.status,
          stars: result.state.stars,
          finishedAt: finished ? new Date() : null,
          moves: {
            create: {
              stepOrder: nextStepOrder,
              word: newWord,
            },
          },
        },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });

      return {
        accepted: true,
        game: toPublicGameView(updated.id, hydrateGameState(updated)),
      };
    });
  }

  async undo(id: string): Promise<PublicGameView | null> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.game.findUnique({
        where: { id },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });
      if (!found) return null;

      const currentState = hydrateGameState(found);
      const nextState = undoMove(currentState);
      if (nextState.ladder.length === currentState.ladder.length) {
        return toPublicGameView(found.id, currentState);
      }

      const removedStepOrder = currentState.ladder.length - 1;
      await tx.gameMove.delete({
        where: {
          gameId_stepOrder: {
            gameId: id,
            stepOrder: removedStepOrder,
          },
        },
      });

      const updated = await tx.game.update({
        where: { id },
        data: {
          jumpsUsed: nextState.jumpsUsed,
        },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });

      return toPublicGameView(updated.id, hydrateGameState(updated));
    });
  }

  async restart(id: string): Promise<PublicGameView | null> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.game.findUnique({
        where: { id },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });
      if (!found) return null;

      const nextState = restartGame(hydrateGameState(found));
      await tx.gameMove.deleteMany({
        where: {
          gameId: id,
          stepOrder: { gt: 0 },
        },
      });

      const updated = await tx.game.update({
        where: { id },
        data: {
          jumpsUsed: 0,
          status: 'active',
          stars: null,
          finishedAt: null,
        },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });

      return toPublicGameView(updated.id, hydrateGameState(updated));
    });
  }

  async abandon(id: string): Promise<PublicGameView | null> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.game.findUnique({
        where: { id },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });
      if (!found) return null;

      const nextState = abandonGame(hydrateGameState(found));
      const updated = await tx.game.update({
        where: { id },
        data: {
          status: nextState.status,
          finishedAt: new Date(),
        },
        include: {
          challenge: true,
          moves: { orderBy: { stepOrder: 'asc' } },
        },
      });

      return toPublicGameView(updated.id, hydrateGameState(updated));
    });
  }
}
