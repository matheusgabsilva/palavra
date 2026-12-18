import { PrismaClient } from '@prisma/client';
import type { AiConfig } from './config.js';
import { AiProviderError, type AiProvider } from './provider.js';
import type {
  ChallengeEvaluationInput,
  ChallengeEvaluationItem,
  WordCurationItem,
} from './schemas.js';

export interface CurateWordsResult {
  requested: number;
  fromCacheOrDb: number;
  processedByAi: number;
  failedBatches: number;
  errors: string[];
  items: WordCurationItem[];
  totalPromptTokens: number;
  totalOutputTokens: number;
}

export interface EvaluateChallengeResult {
  cached: boolean;
  evaluation: ChallengeEvaluationItem;
  provider: string;
  model: string;
  promptTokens: number | null;
  outputTokens: number | null;
}

export class AiCurationService {
  private readonly provider: AiProvider;
  private readonly prisma: PrismaClient | null;
  private readonly config: AiConfig;
  private readonly wordCache = new Map<string, WordCurationItem>();
  private readonly challengeCache = new Map<string, ChallengeEvaluationItem>();
  private readonly maxCacheEntries = 500;

  constructor(
    provider: AiProvider,
    config: AiConfig,
    prisma: PrismaClient | null = null
  ) {
    this.provider = provider;
    this.config = config;
    this.prisma = prisma;
  }

  private setWordCache(key: string, val: WordCurationItem) {
    if (this.wordCache.size >= this.maxCacheEntries) {
      const oldest = this.wordCache.keys().next().value;
      if (oldest !== undefined) this.wordCache.delete(oldest);
    }
    this.wordCache.set(key, val);
  }

  private setChallengeCache(key: string, val: ChallengeEvaluationItem) {
    if (this.challengeCache.size >= this.maxCacheEntries) {
      const oldest = this.challengeCache.keys().next().value;
      if (oldest !== undefined) this.challengeCache.delete(oldest);
    }
    this.challengeCache.set(key, val);
  }

  async curateWords(
    rawWords: string[],
    options: { forceReprocess?: boolean } = {}
  ): Promise<CurateWordsResult> {
    const normalizedInput = Array.from(
      new Set(
        rawWords
          .map((w) => w.trim().toLocaleUpperCase('pt-BR'))
          .filter((w) => w.length > 0)
      )
    );

    const results: WordCurationItem[] = [];
    const toProcess: string[] = [];
    let fromCacheOrDb = 0;

    for (const word of normalizedInput) {
      if (!options.forceReprocess && this.wordCache.has(word)) {
        results.push(this.wordCache.get(word)!);
        fromCacheOrDb++;
        continue;
      }

      if (!options.forceReprocess && this.prisma) {
        const existing = await this.prisma.wordCuration.findFirst({
          where: { word: { canonical: word } },
          include: { word: true },
        });
        if (existing) {
          const item: WordCurationItem = {
            word: existing.word.canonical,
            definition: existing.definition,
            meaningPtBr: existing.meaningPtBr,
            familiarity: existing.familiarity,
            category: existing.category as WordCurationItem['category'],
            rationale: existing.rationale,
            notes: existing.notes,
            uncertain: existing.uncertain,
          };
          this.setWordCache(word, item);
          results.push(item);
          fromCacheOrDb++;
          continue;
        }
      }

      toProcess.push(word);
    }

    if (toProcess.length === 0) {
      return {
        requested: normalizedInput.length,
        fromCacheOrDb,
        processedByAi: 0,
        failedBatches: 0,
        errors: [],
        items: results,
        totalPromptTokens: 0,
        totalOutputTokens: 0,
      };
    }

    // Divide em lotes configuráveis
    const batches: string[][] = [];
    for (let i = 0; i < toProcess.length; i += this.config.batchSize) {
      batches.push(toProcess.slice(i, i + this.config.batchSize));
    }

    let processedByAi = 0;
    let failedBatches = 0;
    const errors: string[] = [];
    let totalPromptTokens = 0;
    let totalOutputTokens = 0;

    // Executa lotes respeitando limite de concorrência
    for (let i = 0; i < batches.length; i += this.config.maxConcurrency) {
      const slice = batches.slice(i, i + this.config.maxConcurrency);
      const settled = await Promise.allSettled(
        slice.map(async (batch) => {
          const res = await this.provider.curateWordsBatch(batch);
          return res;
        })
      );

      for (const outcome of settled) {
        if (outcome.status === 'rejected') {
          failedBatches++;
          const msg =
            outcome.reason instanceof AiProviderError
              ? `${outcome.reason.code}: ${outcome.reason.message}`
              : String(outcome.reason);
          errors.push(msg);
          continue;
        }

        const { items, usage } = outcome.value;
        totalPromptTokens += usage.promptTokens ?? 0;
        totalOutputTokens += usage.outputTokens ?? 0;

        for (const item of items) {
          processedByAi++;
          this.setWordCache(item.word, item);
          results.push(item);

          if (this.prisma) {
            const wordRow = await this.prisma.word.findUnique({
              where: { canonical: item.word },
            });
            if (wordRow) {
              await this.prisma.wordCuration.upsert({
                where: { wordId: wordRow.id },
                create: {
                  wordId: wordRow.id,
                  definition: item.definition,
                  meaningPtBr: item.meaningPtBr,
                  familiarity: item.familiarity,
                  category: item.category,
                  rationale: item.rationale,
                  notes: item.notes,
                  provider: this.provider.providerName,
                  model: this.provider.modelName,
                  reviewStatus: item.uncertain ? 'pending_review' : 'pending_review',
                  uncertain: item.uncertain,
                  promptTokens: usage.promptTokens,
                  outputTokens: usage.outputTokens,
                },
                update: {
                  definition: item.definition,
                  meaningPtBr: item.meaningPtBr,
                  familiarity: item.familiarity,
                  category: item.category,
                  rationale: item.rationale,
                  notes: item.notes,
                  provider: this.provider.providerName,
                  model: this.provider.modelName,
                  uncertain: item.uncertain,
                  promptTokens: usage.promptTokens,
                  outputTokens: usage.outputTokens,
                },
              });
            }
          }
        }
      }
    }

    return {
      requested: normalizedInput.length,
      fromCacheOrDb,
      processedByAi,
      failedBatches,
      errors,
      items: results,
      totalPromptTokens,
      totalOutputTokens,
    };
  }

  async evaluateChallenge(
    input: ChallengeEvaluationInput,
    options: { forceReprocess?: boolean } = {}
  ): Promise<EvaluateChallengeResult> {
    const startWord = input.startWord.trim().toLocaleUpperCase('pt-BR');
    const targetWord = input.targetWord.trim().toLocaleUpperCase('pt-BR');
    const cacheKey = `${input.difficulty}:${startWord}:${targetWord}`;

    if (!options.forceReprocess && this.challengeCache.has(cacheKey)) {
      return {
        cached: true,
        evaluation: this.challengeCache.get(cacheKey)!,
        provider: this.provider.providerName,
        model: this.provider.modelName,
        promptTokens: null,
        outputTokens: null,
      };
    }

    if (!options.forceReprocess && this.prisma) {
      const existing = await this.prisma.challengeEvaluation.findUnique({
        where: {
          difficulty_startWord_targetWord: {
            difficulty: input.difficulty,
            startWord,
            targetWord,
          },
        },
      });
      if (existing) {
        const evalItem: ChallengeEvaluationItem = {
          familiarityScore: existing.familiarityScore,
          obscurityRisk: existing.obscurityRisk as ChallengeEvaluationItem['obscurityRisk'],
          frustrationRisk: existing.frustrationRisk as ChallengeEvaluationItem['frustrationRisk'],
          recommendation: existing.recommendation as ChallengeEvaluationItem['recommendation'],
          rationale: existing.rationale,
        };
        this.setChallengeCache(cacheKey, evalItem);
        return {
          cached: true,
          evaluation: evalItem,
          provider: existing.provider,
          model: existing.model,
          promptTokens: existing.promptTokens,
          outputTokens: existing.outputTokens,
        };
      }
    }

    const { evaluation, usage } = await this.provider.evaluateChallenge({
      ...input,
      startWord,
      targetWord,
    });

    this.setChallengeCache(cacheKey, evaluation);

    if (this.prisma) {
      await this.prisma.challengeEvaluation.upsert({
        where: {
          difficulty_startWord_targetWord: {
            difficulty: input.difficulty,
            startWord,
            targetWord,
          },
        },
        create: {
          difficulty: input.difficulty,
          startWord,
          targetWord,
          optimalDistance: input.optimalDistance,
          familiarityScore: evaluation.familiarityScore,
          obscurityRisk: evaluation.obscurityRisk,
          frustrationRisk: evaluation.frustrationRisk,
          recommendation: evaluation.recommendation,
          rationale: evaluation.rationale,
          provider: this.provider.providerName,
          model: this.provider.modelName,
          reviewStatus: 'pending_review',
          promptTokens: usage.promptTokens,
          outputTokens: usage.outputTokens,
        },
        update: {
          optimalDistance: input.optimalDistance,
          familiarityScore: evaluation.familiarityScore,
          obscurityRisk: evaluation.obscurityRisk,
          frustrationRisk: evaluation.frustrationRisk,
          recommendation: evaluation.recommendation,
          rationale: evaluation.rationale,
          provider: this.provider.providerName,
          model: this.provider.modelName,
          promptTokens: usage.promptTokens,
          outputTokens: usage.outputTokens,
        },
      });
    }

    return {
      cached: false,
      evaluation,
      provider: this.provider.providerName,
      model: this.provider.modelName,
      promptTokens: usage.promptTokens,
      outputTokens: usage.outputTokens,
    };
  }

  async listCurations(options: { reviewStatus?: string; limit?: number } = {}) {
    if (!this.prisma) return [];
    return this.prisma.wordCuration.findMany({
      where: options.reviewStatus ? { reviewStatus: options.reviewStatus } : undefined,
      include: { word: { select: { canonical: true, length: true, status: true } } },
      orderBy: { analyzedAt: 'desc' },
      take: Math.min(100, options.limit ?? 50),
    });
  }

  async listChallengeEvaluations(limit = 50) {
    if (!this.prisma) return [];
    return this.prisma.challengeEvaluation.findMany({
      orderBy: { analyzedAt: 'desc' },
      take: Math.min(100, limit),
    });
  }
}
