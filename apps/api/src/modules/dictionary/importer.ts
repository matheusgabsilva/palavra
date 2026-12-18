import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { processDictionarySources } from './processor.js';
import type { DictionarySourceInput, ImportStatistics, ProcessedWordEntry } from './types.js';

export interface ImportOptions {
  rootDir: string;
  dryRun?: boolean;
  persistToDb?: boolean;
}

export interface ImportResult {
  stats: ImportStatistics;
  persistedToDb: boolean;
  dbError?: string;
  statsFilePath: string;
}

async function readLines(filePath: string): Promise<string[]> {
  const content = await fs.readFile(filePath, 'utf-8');
  return content.split(/\r?\n/);
}

async function loadBlocklist(rootDir: string): Promise<Set<string>> {
  const blocklistPath = path.join(rootDir, 'dictionary', 'config', 'blocklist.txt');
  try {
    const lines = await readLines(blocklistPath);
    return new Set(
      lines
        .map((l) => l.trim().toLocaleUpperCase('pt-BR'))
        .filter((l) => l.length > 0 && !l.startsWith('#'))
    );
  } catch {
    return new Set();
  }
}

export async function runDictionaryImport(options: ImportOptions): Promise<ImportResult> {
  const { rootDir, dryRun = false, persistToDb = true } = options;

  const pythonprobrPath = path.join(
    rootDir,
    'dictionary',
    'source',
    'pythonprobr-palavras',
    'palavras.txt'
  );
  const imeUspPath = path.join(rootDir, 'dictionary', 'source', 'ime-usp', 'br-utf8.txt');

  const [pythonprobrLines, imeUspLines, blocklist] = await Promise.all([
    readLines(pythonprobrPath),
    readLines(imeUspPath),
    loadBlocklist(rootDir),
  ]);

  const sources: DictionarySourceInput[] = [
    {
      name: 'pythonprobr-palavras',
      version: 'master-libreoffice-pt_BR',
      lines: pythonprobrLines,
    },
    {
      name: 'ime-usp-br-utf8',
      version: 'cc-by-br-utf8',
      lines: imeUspLines,
    },
  ];

  const { entries, stats } = processDictionarySources(sources, blocklist);

  const processedDir = path.join(rootDir, 'dictionary', 'processed');
  await fs.mkdir(processedDir, { recursive: true });

  const statsFilePath = path.join(processedDir, 'import-stats.json');
  await fs.writeFile(statsFilePath, JSON.stringify(stats, null, 2), 'utf-8');

  // Salva amostra/resumo sem sobrescrever nada desnecessariamente
  if (!dryRun) {
    const wordsFilePath = path.join(processedDir, 'words-consolidated.jsonl');
    const lines = entries.map((e) => JSON.stringify(e)).join('\n');
    await fs.writeFile(wordsFilePath, lines, 'utf-8');
  }

  let persistedToDb = false;
  let dbError: string | undefined;

  if (!dryRun && persistToDb) {
    const prisma = new PrismaClient();
    try {
      await prisma.$connect();
      await persistEntriesToPostgres(prisma, entries, stats);
      persistedToDb = true;
    } catch (err) {
      dbError = err instanceof Error ? err.message : String(err);
    } finally {
      await prisma.$disconnect();
    }
  }

  return {
    stats,
    persistedToDb,
    dbError,
    statsFilePath,
  };
}

/**
 * Persiste entradas no PostgreSQL de forma idempotente (sem duplicar registros em reexecuções).
 */
export async function persistEntriesToPostgres(
  prisma: PrismaClient,
  entries: ProcessedWordEntry[],
  stats: ImportStatistics
): Promise<void> {
  const startedAt = new Date();
  const batchSize = 2000;

  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    await prisma.word.createMany({
      data: batch.map((e) => ({
        canonical: e.canonical,
        normalized: e.normalized,
        length: e.length,
        primarySource: e.primarySource,
        sources: e.sources,
        sourceVersion: e.sourceVersion,
        grammatical: e.grammatical,
        frequency: e.frequency,
        status: e.status,
        blockReason: e.blockReason,
        isProperNoun: e.isProperNoun,
      })),
      skipDuplicates: true,
    });
  }

  await prisma.dictionaryImportRun.create({
    data: {
      startedAt,
      finishedAt: new Date(),
      totalRawEntries: stats.totalRawEntries,
      totalImported: stats.totalUniqueWords,
      totalDuplicates: stats.totalDuplicates,
      totalDiscarded: stats.totalDiscarded,
      discardBreakdownJson: JSON.stringify(stats.discardBreakdown),
      lengthDistributionJson: JSON.stringify(stats.lengthDistribution),
      sourcesSummaryJson: JSON.stringify(stats.sourcesSummary),
    },
  });
}
