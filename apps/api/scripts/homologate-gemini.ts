import { PrismaClient } from '@prisma/client';
import { loadAiConfig } from '../src/modules/ai/config.js';
import { GeminiAiProvider } from '../src/modules/ai/provider.js';
import { AiCurationService } from '../src/modules/ai/curationService.js';

const WORDS_SAMPLE = ['SINO', 'FOME', 'LADO', 'FIGO', 'FONTE', 'VINHO'];

async function main() {
  const forceReprocess = process.argv.includes('--force');
  const config = loadAiConfig();
  const provider = new GeminiAiProvider(config);

  if (!provider.isConfigured()) {
    throw new Error('GEMINI_API_KEY não configurada no ambiente.');
  }

  console.log(`Provedor: ${provider.providerName} | Modelo: ${provider.modelName}`);
  const prisma = new PrismaClient();
  await prisma.$connect();

  try {
    const service = new AiCurationService(provider, config, prisma);
    const result = await service.curateWords(WORDS_SAMPLE, { forceReprocess });

    console.log('=== Resultado da Execução ===');
    console.log(
      JSON.stringify(
        {
          requested: result.requested,
          processedByAi: result.processedByAi,
          fromCacheOrDb: result.fromCacheOrDb,
          failedBatches: result.failedBatches,
          errors: result.errors,
          totalPromptTokens: result.totalPromptTokens,
          totalOutputTokens: result.totalOutputTokens,
        },
        null,
        2
      )
    );

    const persisted = await prisma.wordCuration.findMany({
      where: { word: { canonical: { in: WORDS_SAMPLE } } },
      include: { word: { select: { canonical: true, status: true } } },
      orderBy: { id: 'asc' },
    });

    console.log(`Registros persistidos em WordCuration: ${persisted.length}`);
    console.log(
      JSON.stringify(
        persisted.map((r) => ({
          word: r.word.canonical,
          wordStatusInDict: r.word.status,
          category: r.category,
          familiarity: r.familiarity,
          reviewStatus: r.reviewStatus,
          uncertain: r.uncertain,
          model: r.model,
          promptTokens: r.promptTokens,
          outputTokens: r.outputTokens,
          definition: r.definition,
        })),
        null,
        2
      )
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Erro na homologação:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
