export const ALLOWED_WORD_CATEGORIES = [
  'common',
  'uncommon',
  'rare',
  'regional',
  'obsolete',
  'ambiguous',
] as const;

export type WordCategory = (typeof ALLOWED_WORD_CATEGORIES)[number];

export const ALLOWED_RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof ALLOWED_RISK_LEVELS)[number];

export const ALLOWED_RECOMMENDATIONS = ['approve', 'review', 'reject'] as const;
export type EditorialRecommendation = (typeof ALLOWED_RECOMMENDATIONS)[number];

export interface WordCurationItem {
  word: string;
  definition: string | null;
  meaningPtBr: string | null;
  familiarity: number | null;
  category: WordCategory;
  rationale: string | null;
  notes: string | null;
  uncertain: boolean;
}

export interface ChallengeEvaluationInput {
  difficulty: string;
  startWord: string;
  targetWord: string;
  optimalDistance: number;
  lexicalMetadata?: Record<string, unknown>;
}

export interface ChallengeEvaluationItem {
  familiarityScore: number | null;
  obscurityRisk: RiskLevel;
  frustrationRisk: RiskLevel;
  recommendation: EditorialRecommendation;
  rationale: string | null;
}

export interface AiUsageMetrics {
  promptTokens: number | null;
  outputTokens: number | null;
}

function asNonEmptyString(val: unknown): string | null {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function asBoundedInt(val: unknown, min: number, max: number): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const rounded = Math.round(val);
  return rounded >= min && rounded <= max ? rounded : null;
}

export function validateWordCurationBatch(
  rawJson: unknown,
  expectedWords: string[]
): { items: WordCurationItem[]; invalidCount: number } {
  const expectedSet = new Set(expectedWords.map((w) => w.toLocaleUpperCase('pt-BR')));
  const arr = Array.isArray(rawJson)
    ? rawJson
    : typeof rawJson === 'object' && rawJson !== null && Array.isArray((rawJson as { items?: unknown }).items)
      ? (rawJson as { items: unknown[] }).items
      : null;

  if (!arr) {
    throw new Error('AI_INVALID_JSON_SCHEMA: esperado array de curadoria.');
  }

  const items: WordCurationItem[] = [];
  let invalidCount = 0;

  for (const raw of arr) {
    if (typeof raw !== 'object' || raw === null) {
      invalidCount++;
      continue;
    }
    const obj = raw as Record<string, unknown>;
    const word = asNonEmptyString(obj.word)?.toLocaleUpperCase('pt-BR');
    if (!word || !expectedSet.has(word)) {
      invalidCount++;
      continue;
    }

    const rawCat = asNonEmptyString(obj.category);
    const categoryValid =
      rawCat !== null && (ALLOWED_WORD_CATEGORIES as readonly string[]).includes(rawCat);
    const category: WordCategory = categoryValid ? (rawCat as WordCategory) : 'ambiguous';

    const familiarity = asBoundedInt(obj.familiarity, 1, 5);
    const definition = asNonEmptyString(obj.definition);
    const meaningPtBr = asNonEmptyString(obj.meaningPtBr);
    const rationale = asNonEmptyString(obj.rationale);
    const notes = asNonEmptyString(obj.notes);

    const uncertain =
      Boolean(obj.uncertain) || !categoryValid || familiarity === null || definition === null;

    items.push({
      word,
      definition,
      meaningPtBr,
      familiarity,
      category,
      rationale,
      notes,
      uncertain,
    });
  }

  return { items, invalidCount };
}

export function validateChallengeEvaluation(rawJson: unknown): ChallengeEvaluationItem {
  if (typeof rawJson !== 'object' || rawJson === null || Array.isArray(rawJson)) {
    throw new Error('AI_INVALID_JSON_SCHEMA: esperado objeto de avaliação.');
  }
  const obj = rawJson as Record<string, unknown>;

  const rawObs = asNonEmptyString(obj.obscurityRisk);
  const rawFrust = asNonEmptyString(obj.frustrationRisk);
  const rawRec = asNonEmptyString(obj.recommendation);

  if (
    !rawObs ||
    !(ALLOWED_RISK_LEVELS as readonly string[]).includes(rawObs) ||
    !rawFrust ||
    !(ALLOWED_RISK_LEVELS as readonly string[]).includes(rawFrust) ||
    !rawRec ||
    !(ALLOWED_RECOMMENDATIONS as readonly string[]).includes(rawRec)
  ) {
    throw new Error('AI_INVALID_JSON_SCHEMA: campos obrigatórios inválidos na avaliação.');
  }

  return {
    familiarityScore: asBoundedInt(obj.familiarityScore, 1, 5),
    obscurityRisk: rawObs as RiskLevel,
    frustrationRisk: rawFrust as RiskLevel,
    recommendation: rawRec as EditorialRecommendation,
    rationale: asNonEmptyString(obj.rationale),
  };
}
