import type { DifficultyConfig, DifficultyId } from '../types.js';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  facil: {
    id: 'facil',
    label: 'Fácil',
    wordLength: 4,
    maxJumps: 7,
    description: 'Palavras de 4 letras, até 7 saltos.',
  },
  medio: {
    id: 'medio',
    label: 'Médio',
    wordLength: 5,
    maxJumps: 9,
    description: 'Palavras de 5 letras, até 9 saltos.',
  },
  dificil: {
    id: 'dificil',
    label: 'Difícil',
    wordLength: 6,
    maxJumps: 11,
    description: 'Palavras de 6 letras, até 11 saltos.',
  },
  expert: {
    id: 'expert',
    label: 'Expert',
    wordLength: 7,
    maxJumps: 13,
    description: 'Palavras de 7 letras, até 13 saltos.',
  },
};

export const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTIES.facil,
  DIFFICULTIES.medio,
  DIFFICULTIES.dificil,
  DIFFICULTIES.expert,
];
