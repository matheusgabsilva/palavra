import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WordGraph } from '@chegar/game-engine';
import { buildApp } from '../src/app.js';
import { loadAiConfig } from '../src/modules/ai/config.js';
import { AiCurationService } from '../src/modules/ai/curationService.js';
import { AiProviderError, GeminiAiProvider, type GeminiClientLike } from '../src/modules/ai/provider.js';

describe('Módulo de IA (Gemini) — Fase 5', () => {
  it('deve tratar ausência e presença de GEMINI_API_KEY corretamente', async () => {
    const noKeyConfig = loadAiConfig({ GEMINI_API_KEY: '', GEMINI_MODEL: 'gemini-2.5-flash' });
    const noKeyProvider = new GeminiAiProvider(noKeyConfig);
    assert.equal(noKeyProvider.isConfigured(), false);
    await assert.rejects(
      () => noKeyProvider.curateWordsBatch(['SINO']),
      (err: unknown) => err instanceof AiProviderError && err.code === 'AI_NOT_CONFIGURED'
    );

    const withKeyConfig = loadAiConfig({
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'gemini-2.5-flash',
    });
    const withKeyProvider = new GeminiAiProvider(withKeyConfig);
    assert.equal(withKeyProvider.isConfigured(), true);
    assert.equal(withKeyProvider.modelName, 'gemini-2.5-flash');
  });

  it('deve validar resposta JSON válida e capturar métricas de tokens', async () => {
    const config = loadAiConfig({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-2.5-flash' });
    const mockClient: GeminiClientLike = {
      async generateJson() {
        return {
          text: JSON.stringify([
            {
              word: 'SINO',
              definition: 'Instrumento sonoro metálico',
              meaningPtBr: 'Objeto usado em torres ou portas para emitir som.',
              familiarity: 5,
              category: 'common',
              rationale: 'Palavra cotidiana',
              notes: null,
              uncertain: false,
            },
          ]),
          usage: { promptTokens: 42, outputTokens: 28 },
        };
      },
    };

    const provider = new GeminiAiProvider(config, mockClient, 1);
    const res = await provider.curateWordsBatch(['SINO']);
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].category, 'common');
    assert.equal(res.items[0].familiarity, 5);
    assert.equal(res.usage.promptTokens, 42);
    assert.equal(res.usage.outputTokens, 28);
  });

  it('deve rejeitar resposta JSON inválida ou schema inválido', async () => {
    const config = loadAiConfig({ GEMINI_API_KEY: 'k', AI_MAX_RETRIES: '0' });

    const badJsonProvider = new GeminiAiProvider(
      config,
      {
        async generateJson() {
          return { text: '{broken-json', usage: { promptTokens: null, outputTokens: null } };
        },
      },
      1
    );
    await assert.rejects(
      () => badJsonProvider.curateWordsBatch(['SINO']),
      (err: unknown) => err instanceof AiProviderError && err.code === 'AI_INVALID_RESPONSE'
    );

    const badSchemaProvider = new GeminiAiProvider(
      config,
      {
        async generateJson() {
          return { text: JSON.stringify({ unexpected: true }), usage: { promptTokens: null, outputTokens: null } };
        },
      },
      1
    );
    await assert.rejects(
      () => badSchemaProvider.curateWordsBatch(['SINO']),
      (err: unknown) => err instanceof AiProviderError && err.code === 'AI_INVALID_RESPONSE'
    );
  });

  it('deve aplicar retry com backoff em timeout, erro HTTP transitório e rate limit', async () => {
    const config = loadAiConfig({ GEMINI_API_KEY: 'k', AI_MAX_RETRIES: '2' });

    let attempts = 0;
    const rateLimitProvider = new GeminiAiProvider(
      config,
      {
        async generateJson() {
          attempts++;
          if (attempts === 1) {
            throw new AiProviderError('AI_RATE_LIMITED', '429', true);
          }
          if (attempts === 2) {
            throw new AiProviderError('AI_TIMEOUT', 'timeout', true);
          }
          return {
            text: JSON.stringify({
              familiarityScore: 4,
              obscurityRisk: 'low',
              frustrationRisk: 'low',
              recommendation: 'approve',
              rationale: 'Bom desafio',
            }),
            usage: { promptTokens: 10, outputTokens: 10 },
          };
        },
      },
      1
    );

    const res = await rateLimitProvider.evaluateChallenge({
      difficulty: 'facil',
      startWord: 'LADO',
      targetWord: 'FIGO',
      optimalDistance: 3,
    });
    assert.equal(attempts, 3);
    assert.equal(res.evaluation.recommendation, 'approve');
  });

  it('deve processar em lotes respeitando concorrência e usar cache para evitar reprocessamento', async () => {
    const config = loadAiConfig({
      GEMINI_API_KEY: 'k',
      AI_BATCH_SIZE: '2',
      AI_MAX_CONCURRENCY: '1',
      AI_MAX_RETRIES: '0',
    });

    let calls = 0;
    const batchClient: GeminiClientLike = {
      async generateJson({ prompt }) {
        calls++;
        const match = prompt.match(/Palavras: (.+)$/);
        const words = (match?.[1] ?? '').split(',').map((w) => w.trim());
        return {
          text: JSON.stringify(
            words.map((w) => ({
              word: w,
              definition: `Def ${w}`,
              meaningPtBr: `Significado ${w}`,
              familiarity: 4,
              category: 'common',
              rationale: 'ok',
              uncertain: false,
            }))
          ),
          usage: { promptTokens: 15, outputTokens: 20 },
        };
      },
    };

    const provider = new GeminiAiProvider(config, batchClient, 1);
    const service = new AiCurationService(provider, config, null);

    // 3 palavras com batchSize=2 -> 2 chamadas
    const first = await service.curateWords(['SINO', 'FOME', 'LADO']);
    assert.equal(calls, 2);
    assert.equal(first.processedByAi, 3);
    assert.equal(first.fromCacheOrDb, 0);

    // Segunda chamada com as mesmas palavras deve vir 100% do cache (0 chamadas extras)
    const second = await service.curateWords(['SINO', 'FOME', 'LADO']);
    assert.equal(calls, 2);
    assert.equal(second.fromCacheOrDb, 3);
    assert.equal(second.processedByAi, 0);
  });

  it('deve proteger endpoints administrativos com x-admin-key e validar desafio via BFS antes da IA', async () => {
    const graph = new WordGraph([
      { canonical: 'LADO', status: 'approved' },
      { canonical: 'LIDO', status: 'approved' },
      { canonical: 'LIGO', status: 'approved' },
      { canonical: 'FIGO', status: 'approved' },
      { canonical: 'ZULU', status: 'approved' },
    ]);

    // 1. Sem ADMIN_API_KEY -> 503
    const appDisabled = await buildApp({
      graph,
      aiConfig: loadAiConfig({ ADMIN_API_KEY: '' }),
    });
    const resDisabled = await appDisabled.inject({
      method: 'GET',
      url: '/api/v1/admin/ai/curations',
    });
    assert.equal(resDisabled.statusCode, 503);
    await appDisabled.close();

    // 2. Com ADMIN_API_KEY -> 401 sem header / 200 com header válido / 422 desafio sem caminho BFS
    const aiConfig = loadAiConfig({
      ADMIN_API_KEY: 'secret-admin-key',
      GEMINI_API_KEY: 'k',
    });
    const mockProvider = new GeminiAiProvider(
      aiConfig,
      {
        async generateJson() {
          return {
            text: JSON.stringify({
              familiarityScore: 5,
              obscurityRisk: 'low',
              frustrationRisk: 'low',
              recommendation: 'approve',
              rationale: 'Desafio claro',
            }),
            usage: { promptTokens: 12, outputTokens: 12 },
          };
        },
      },
      1
    );

    const app = await buildApp({
      graph,
      aiConfig,
      aiProvider: mockProvider,
    });

    const unauth = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/ai/curations',
    });
    assert.equal(unauth.statusCode, 401);

    const noPathEval = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/evaluate-challenge',
      headers: { 'x-admin-key': 'secret-admin-key' },
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'ZULU' },
    });
    assert.equal(noPathEval.statusCode, 422);

    const okEval = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/evaluate-challenge',
      headers: { 'x-admin-key': 'secret-admin-key' },
      payload: { difficulty: 'facil', startWord: 'LADO', targetWord: 'FIGO' },
    });
    assert.equal(okEval.statusCode, 200);
    assert.equal(okEval.json().evaluation.recommendation, 'approve');

    await app.close();
  });
});
