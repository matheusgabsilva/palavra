import { countLetterDifferences, isOnlyLetters, normalizeWord, WordGraph } from '../graph/wordGraph.js';
import type { GameState, MoveValidationResult } from '../types.js';

/**
 * Valida uma jogada seguindo estritamente a ordem oficial das regras:
 * 1. Partida ativa e limite de saltos disponível
 * 2. Entrada não vazia e apenas letras
 * 3. Tamanho correto
 * 4. Exatamente uma letra diferente da palavra atual
 * 5. Não bloqueada e existente no dicionário aprovado
 * 6. Não repetida na escada atual
 */
export function validateMove(
  state: GameState,
  rawWord: string,
  graph: WordGraph
): MoveValidationResult {
  if (state.status !== 'active') {
    return {
      valid: false,
      code: 'GAME_NOT_ACTIVE',
      message: 'Esta partida já foi encerrada.',
    };
  }

  if (state.jumpsUsed >= state.maxJumps) {
    return {
      valid: false,
      code: 'MAX_JUMPS_REACHED',
      message: 'Você utilizou todos os saltos disponíveis.',
    };
  }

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
  if (normalized.length !== state.wordLength) {
    return {
      valid: false,
      code: 'INVALID_LENGTH',
      message: `A palavra precisa ter ${state.wordLength} letras.`,
    };
  }

  const currentWord = state.ladder[state.ladder.length - 1];
  const diff = countLetterDifferences(currentWord, normalized);

  if (diff === 0) {
    return {
      valid: false,
      code: 'SAME_WORD',
      message: 'Essa já é a palavra atual.',
    };
  }

  if (diff !== 1) {
    return {
      valid: false,
      code: 'INVALID_LETTER_DIFF',
      message: 'Você só pode trocar uma letra por vez.',
    };
  }

  if (graph.isBlocked(normalized)) {
    return {
      valid: false,
      code: 'WORD_BLOCKED',
      message: 'Essa palavra não é aceita no jogo.',
    };
  }

  if (!graph.hasWord(normalized)) {
    return {
      valid: false,
      code: 'WORD_NOT_FOUND',
      message: 'Essa palavra não está no dicionário do jogo.',
    };
  }

  const alreadyUsed = state.ladder.some((w) => normalizeWord(w) === normalized);
  if (alreadyUsed) {
    return {
      valid: false,
      code: 'WORD_REPEATED',
      message: 'Você já passou por essa palavra nesta partida.',
    };
  }

  return {
    valid: true,
    canonical: graph.getCanonical(normalized) ?? normalized,
    normalized,
  };
}
