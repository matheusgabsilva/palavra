import type { Prisma, PrismaClient } from '@prisma/client';
import { ALLOWED_WORD_CATEGORIES, type WordCategory } from './schemas.js';

export interface ListCurationsQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
  familiarity?: number;
  reviewStatus?: string;
  uncertain?: boolean;
  sortBy?: 'analyzedAt' | 'familiarity';
  sortDir?: 'asc' | 'desc';
}

export interface UpdateCurationInput {
  definition?: string | null;
  meaningPtBr?: string | null;
  category?: WordCategory;
  familiarity?: number | null;
  notes?: string | null;
  uncertain?: boolean;
  reviewStatus?: 'pending_review' | 'approved' | 'rejected';
}

export interface ListChallengeEvaluationsQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  recommendation?: string;
  difficulty?: string;
  obscurityRisk?: string;
  frustrationRisk?: string;
}

export class AdminCurationDataService {
  private readonly prisma: PrismaClient | null;

  constructor(prisma: PrismaClient | null) {
    this.prisma = prisma;
  }

  private requirePrisma(): PrismaClient {
    if (!this.prisma) {
      throw new Error('PostgreSQL não conectado para operações administrativas.');
    }
    return this.prisma;
  }

  async getDashboardStats() {
    const prisma = this.requirePrisma();

    const [
      totalAnalyzed,
      pendingReview,
      approved,
      rejected,
      uncertain,
      challengesEvaluated,
      challengeRecs,
      wordTokenSums,
      challengeTokenSums,
      recentAudits,
    ] = await Promise.all([
      prisma.wordCuration.count(),
      prisma.wordCuration.count({ where: { reviewStatus: 'pending_review' } }),
      prisma.wordCuration.count({ where: { reviewStatus: 'approved' } }),
      prisma.wordCuration.count({ where: { reviewStatus: 'rejected' } }),
      prisma.wordCuration.count({ where: { uncertain: true } }),
      prisma.challengeEvaluation.count(),
      prisma.challengeEvaluation.groupBy({
        by: ['recommendation'],
        _count: { _all: true },
      }),
      prisma.wordCuration.aggregate({
        _sum: { promptTokens: true, outputTokens: true },
      }),
      prisma.challengeEvaluation.aggregate({
        _sum: { promptTokens: true, outputTokens: true },
      }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const recommendations = { approve: 0, review: 0, reject: 0 };
    for (const row of challengeRecs) {
      if (row.recommendation in recommendations) {
        recommendations[row.recommendation as keyof typeof recommendations] = row._count._all;
      }
    }

    const totalPromptTokens =
      (wordTokenSums._sum.promptTokens ?? 0) + (challengeTokenSums._sum.promptTokens ?? 0);
    const totalOutputTokens =
      (wordTokenSums._sum.outputTokens ?? 0) + (challengeTokenSums._sum.outputTokens ?? 0);

    return {
      words: {
        totalAnalyzed,
        pendingReview,
        approved,
        rejected,
        uncertain,
      },
      challenges: {
        totalEvaluated: challengesEvaluated,
        recommendations,
      },
      tokens: {
        totalPromptTokens,
        totalOutputTokens,
        totalTokens: totalPromptTokens + totalOutputTokens,
      },
      recentActivities: recentAudits.map((a) => ({
        id: a.id,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        details: a.detailsJson ? JSON.parse(a.detailsJson) : null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async listCurations(query: ListCurationsQuery) {
    const prisma = this.requirePrisma();
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 15));

    const where: Prisma.WordCurationWhereInput = {};
    if (query.search) {
      where.word = {
        canonical: { contains: query.search.trim().toLocaleUpperCase('pt-BR') },
      };
    }
    if (query.category) {
      where.category = query.category;
    }
    if (query.familiarity !== undefined && !Number.isNaN(query.familiarity)) {
      where.familiarity = query.familiarity;
    }
    if (query.reviewStatus) {
      where.reviewStatus = query.reviewStatus;
    }
    if (query.uncertain !== undefined) {
      where.uncertain = query.uncertain;
    }

    const sortField = query.sortBy === 'familiarity' ? 'familiarity' : 'analyzedAt';
    const sortDir = query.sortDir === 'asc' ? 'asc' : 'desc';

    const [total, rows] = await Promise.all([
      prisma.wordCuration.count({ where }),
      prisma.wordCuration.findMany({
        where,
        include: {
          word: {
            select: { id: true, canonical: true, length: true, status: true },
          },
        },
        orderBy: { [sortField]: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async updateCuration(id: number, input: UpdateCurationInput) {
    const prisma = this.requirePrisma();

    if (
      input.category !== undefined &&
      !(ALLOWED_WORD_CATEGORIES as readonly string[]).includes(input.category)
    ) {
      throw new Error('Categoria lexical inválida.');
    }

    if (
      input.familiarity !== undefined &&
      input.familiarity !== null &&
      (input.familiarity < 1 || input.familiarity > 5)
    ) {
      throw new Error('Familiaridade deve ser entre 1 e 5.');
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.wordCuration.findUnique({
        where: { id },
        include: { word: { select: { canonical: true, status: true } } },
      });
      if (!existing) {
        return null;
      }

      const data: Prisma.WordCurationUpdateInput = {};
      if (input.definition !== undefined) data.definition = input.definition;
      if (input.meaningPtBr !== undefined) data.meaningPtBr = input.meaningPtBr;
      if (input.category !== undefined) data.category = input.category;
      if (input.familiarity !== undefined) data.familiarity = input.familiarity;
      if (input.notes !== undefined) data.notes = input.notes;
      if (input.uncertain !== undefined) data.uncertain = input.uncertain;
      if (input.reviewStatus !== undefined) data.reviewStatus = input.reviewStatus;

      // IMPORTANTE: Nunca altera Word.status automaticamente
      const updated = await tx.wordCuration.update({
        where: { id },
        data,
        include: {
          word: { select: { id: true, canonical: true, length: true, status: true } },
        },
      });

      const action =
        input.reviewStatus === 'approved'
          ? 'approve'
          : input.reviewStatus === 'rejected'
            ? 'reject'
            : input.reviewStatus === 'pending_review'
              ? 'mark_pending'
              : 'edit';

      await tx.adminAuditLog.create({
        data: {
          action,
          targetType: 'word_curation',
          targetId: String(id),
          detailsJson: JSON.stringify({
            word: updated.word.canonical,
            previousStatus: existing.reviewStatus,
            newStatus: updated.reviewStatus,
          }),
        },
      });

      return updated;
    });
  }

  async listChallengeEvaluations(query: ListChallengeEvaluationsQuery) {
    const prisma = this.requirePrisma();
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 15));

    const where: Prisma.ChallengeEvaluationWhereInput = {};
    if (query.search) {
      const term = query.search.trim().toLocaleUpperCase('pt-BR');
      where.OR = [
        { startWord: { contains: term } },
        { targetWord: { contains: term } },
      ];
    }
    if (query.recommendation) where.recommendation = query.recommendation;
    if (query.difficulty) where.difficulty = query.difficulty;
    if (query.obscurityRisk) where.obscurityRisk = query.obscurityRisk;
    if (query.frustrationRisk) where.frustrationRisk = query.frustrationRisk;

    const [total, items] = await Promise.all([
      prisma.challengeEvaluation.count({ where }),
      prisma.challengeEvaluation.findMany({
        where,
        orderBy: { analyzedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async pickUncuratedApprovedWords(params: { count: number; wordLength?: number }): Promise<string[]> {
    const prisma = this.requirePrisma();
    const take = Math.min(50, Math.max(1, params.count));

    const where: Prisma.WordWhereInput = {
      status: 'approved',
      curation: null,
    };
    if (params.wordLength && params.wordLength >= 4 && params.wordLength <= 7) {
      where.length = params.wordLength;
    }

    const rows = await prisma.word.findMany({
      where,
      select: { canonical: true },
      take,
      orderBy: { id: 'asc' },
    });

    return rows.map((r) => r.canonical);
  }

  async recordBatchAudit(details: {
    requested: number;
    processedByAi: number;
    fromCacheOrDb: number;
    failedBatches: number;
  }) {
    const prisma = this.requirePrisma();
    await prisma.adminAuditLog.create({
      data: {
        action: 'curate_batch',
        targetType: 'word_curation',
        targetId: 'batch',
        detailsJson: JSON.stringify(details),
      },
    });
  }
}
