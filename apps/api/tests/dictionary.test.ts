import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyRawEntry, processDictionarySources } from '../src/modules/dictionary/processor.js';
import { persistEntriesToPostgres } from '../src/modules/dictionary/importer.js';

describe('Módulo Lexical — Fase 2', () => {
  it('deve normalizar acentos e preservar forma canônica em maiúsculas', () => {
    const res = classifyRawEntry('ação');
    assert.equal(res.accepted, true);
    if (res.accepted) {
      assert.equal(res.canonical, 'AÇÃO');
      assert.equal(res.normalized, 'ACAO');
      assert.equal(res.length, 4);
      assert.equal(res.status, 'approved');
      assert.equal(res.isProperNoun, false);
    }
  });

  it('deve rejeitar palavras compostas (espaço e hífen) e registrar motivo', () => {
    const hyphen = classifyRawEntry('guarda-chuva');
    assert.deepEqual(hyphen, { accepted: false, reason: 'compound_hyphen' });

    const space = classifyRawEntry('são paulo');
    assert.deepEqual(space, { accepted: false, reason: 'compound_space' });
  });

  it('deve rejeitar caracteres inválidos, abreviações, apóstrofos e dígitos', () => {
    assert.deepEqual(classifyRawEntry('a.C.'), { accepted: false, reason: 'abbreviation_dot' });
    assert.deepEqual(classifyRawEntry("d'água"), { accepted: false, reason: 'apostrophe' });
    assert.deepEqual(classifyRawEntry('casa123'), { accepted: false, reason: 'digits' });
    assert.deepEqual(classifyRawEntry('ª'), { accepted: false, reason: 'invalid_chars' });
    assert.deepEqual(classifyRawEntry('a'), { accepted: false, reason: 'single_letter' });
    assert.deepEqual(classifyRawEntry('   '), { accepted: false, reason: 'empty' });
  });

  it('deve identificar prováveis nomes próprios por inicial maiúscula', () => {
    const res = classifyRawEntry('Aarão');
    assert.equal(res.accepted, true);
    if (res.accepted) {
      assert.equal(res.isProperNoun, true);
      assert.equal(res.status, 'blocked');
      assert.equal(res.blockReason, 'proper_noun_capitalized');
    }
  });

  it('deve aplicar blocklist editorial', () => {
    const blocklist = new Set(['TERMO']);
    const res = classifyRawEntry('termo', blocklist);
    assert.equal(res.accepted, true);
    if (res.accepted) {
      assert.equal(res.status, 'blocked');
      assert.equal(res.blockReason, 'editorial_blocklist');
    }
  });

  it('deve deduplicar entre duas fontes preservando todas as origens', () => {
    const { entries, stats } = processDictionarySources([
      {
        name: 'pythonprobr-palavras',
        version: 'v1',
        lines: ['casa', 'casa', 'sino', 'guarda-chuva'],
      },
      {
        name: 'ime-usp-br-utf8',
        version: 'v1',
        lines: ['casa', 'fome', 'a.C.', 'Aarão'],
      },
    ]);

    assert.equal(stats.totalRawEntries, 8);
    assert.equal(stats.totalUniqueWords, 4); // CASA, SINO, FOME, AARÃO
    assert.equal(stats.totalDuplicates, 2); // 1 dentro da fonte 1 + 1 entre fontes
    assert.equal(stats.totalDiscarded, 2); // guarda-chuva + a.C.
    assert.equal(stats.totalApproved, 3);
    assert.equal(stats.totalBlocked, 1);
    assert.deepEqual(stats.lengthDistribution, { 4: 3, 5: 1 });

    const casa = entries.find((e) => e.canonical === 'CASA');
    assert.ok(casa);
    assert.equal(casa.primarySource, 'pythonprobr-palavras');
    assert.deepEqual(casa.sources, ['pythonprobr-palavras', 'ime-usp-br-utf8']);
  });

  it('deve desbloquear SINO e FONTE quando aparecerem em minúsculas na segunda fonte, mantendo Aarão bloqueado', () => {
    const { entries } = processDictionarySources([
      {
        name: 'pythonprobr-palavras',
        version: 'v1',
        lines: ['Sino', 'Fonte', 'Aarão'],
      },
      {
        name: 'ime-usp-br-utf8',
        version: 'v1',
        lines: ['sino', 'fonte', 'Aarão'],
      },
    ]);

    const sino = entries.find((e) => e.canonical === 'SINO');
    const fonte = entries.find((e) => e.canonical === 'FONTE');
    const aarao = entries.find((e) => e.canonical === 'AARÃO');

    assert.equal(sino?.status, 'approved');
    assert.equal(sino?.isProperNoun, false);
    assert.deepEqual(sino?.sources, ['pythonprobr-palavras', 'ime-usp-br-utf8']);

    assert.equal(fonte?.status, 'approved');
    assert.equal(fonte?.isProperNoun, false);

    assert.equal(aarao?.status, 'blocked');
    assert.equal(aarao?.blockReason, 'proper_noun_capitalized');
    assert.equal(aarao?.isProperNoun, true);
  });

  it('deve enviar lotes com skipDuplicates para o PostgreSQL garantindo idempotência', async () => {
    const createManyCalls: unknown[] = [];
    let importRunCreated = false;

    const fakePrisma = {
      word: {
        createMany: async (args: unknown) => {
          createManyCalls.push(args);
          return { count: 1 };
        },
      },
      dictionaryImportRun: {
        create: async () => {
          importRunCreated = true;
          return { id: 1 };
        },
      },
    };

    const { entries, stats } = processDictionarySources([
      { name: 'pythonprobr-palavras', version: 'v1', lines: ['casa', 'fome'] },
    ]);

    await persistEntriesToPostgres(fakePrisma as never, entries, stats);

    assert.equal(createManyCalls.length, 1);
    assert.equal((createManyCalls[0] as { skipDuplicates: boolean }).skipDuplicates, true);
    assert.equal(importRunCreated, true);
  });
});
