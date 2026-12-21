export const DUEL_ROUND_DURATION_SECONDS = 60;

export type DuelTargetMode = 'quick' | 'classic' | 'competitive' | 'long';

export interface DuelTargetModeConfig {
  id: DuelTargetMode;
  label: string;
  targetScore: number;
  description: string;
}

export const DUEL_TARGET_MODES: Record<DuelTargetMode, DuelTargetModeConfig> = {
  quick: {
    id: 'quick',
    label: 'Rápida',
    targetScore: 1000,
    description: 'Quem alcançar 1.000 pontos vence',
  },
  classic: {
    id: 'classic',
    label: 'Clássica',
    targetScore: 2000,
    description: 'Quem alcançar 2.000 pontos vence',
  },
  competitive: {
    id: 'competitive',
    label: 'Competitiva',
    targetScore: 3000,
    description: 'Quem alcançar 3.000 pontos vence',
  },
  long: {
    id: 'long',
    label: 'Longa',
    targetScore: 5000,
    description: 'Quem alcançar 5.000 pontos vence',
  },
};

export const DUEL_TARGET_MODE_LIST: DuelTargetModeConfig[] = [
  DUEL_TARGET_MODES.quick,
  DUEL_TARGET_MODES.classic,
  DUEL_TARGET_MODES.competitive,
  DUEL_TARGET_MODES.long,
];

export function isValidDuelTargetMode(value: unknown): value is DuelTargetMode {
  return (
    value === 'quick' ||
    value === 'classic' ||
    value === 'competitive' ||
    value === 'long'
  );
}

export interface DuelScoreBreakdown {
  base: number;
  bonus: number;
  earnedPoints: number;
}

/**
 * Reproduz fielmente a fórmula de pontuação do Quem Sou Eu?:
 * PONTOS = MAX(0, 110 - 10 * attemptNumber) + ROUND(100 * MIN(60, MAX(0, remainingSeconds)) / 60)
 */
export function calculateDuelScore(
  attemptNumber: number,
  remainingSeconds: number
): DuelScoreBreakdown {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const base = Math.max(0, 110 - safeAttempt * 10);
  const tempoParaBonus = Math.min(
    DUEL_ROUND_DURATION_SECONDS,
    Math.max(0, remainingSeconds)
  );
  const bonus = Math.round(100 * (tempoParaBonus / DUEL_ROUND_DURATION_SECONDS));
  return {
    base,
    bonus,
    earnedPoints: base + bonus,
  };
}
