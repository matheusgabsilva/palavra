import { GoogleGenAI, Type } from '@google/genai';
import type { AiConfig } from './config.js';
import {
  validateChallengeEvaluation,
  validateWordCurationBatch,
  type AiUsageMetrics,
  type ChallengeEvaluationInput,
  type ChallengeEvaluationItem,
  type WordCurationItem,
} from './schemas.js';

export class AiProviderError extends Error {
  readonly code:
    | 'AI_NOT_CONFIGURED'
    | 'AI_TIMEOUT'
    | 'AI_RATE_LIMITED'
    | 'AI_HTTP_ERROR'
    | 'AI_INVALID_RESPONSE';
  readonly retryable: boolean;

  constructor(
    code: AiProviderError['code'],
    message: string,
    retryable = false
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface AiProvider {
  readonly providerName: string;
  readonly modelName: string;
  isConfigured(): boolean;
  curateWordsBatch(words: string[]): Promise<{
    items: WordCurationItem[];
    invalidCount: number;
    usage: AiUsageMetrics;
  }>;
  evaluateChallenge(input: ChallengeEvaluationInput): Promise<{
    evaluation: ChallengeEvaluationItem;
    usage: AiUsageMetrics;
  }>;
}

export interface GeminiClientLike {
  generateJson(params: {
    model: string;
    prompt: string;
    responseSchema: Record<string, unknown>;
    timeoutMs: number;
  }): Promise<{ text: string; usage: AiUsageMetrics }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createSdkClient(apiKey: string): GeminiClientLike {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async generateJson({ model, prompt, responseSchema, timeoutMs }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: responseSchema as never,
            temperature: 0.2,
            abortSignal: controller.signal,
          },
        });

        const text = response.text ?? '';
        const usageMeta = response.usageMetadata;
        return {
          text,
          usage: {
            promptTokens: usageMeta?.promptTokenCount ?? null,
            outputTokens: usageMeta?.candidatesTokenCount ?? null,
          },
        };
      } catch (err) {
        if (controller.signal.aborted) {
          throw new AiProviderError('AI_TIMEOUT', `Timeout após ${timeoutMs}ms ao chamar Gemini.`, true);
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.toLowerCase().includes('rate') || msg.toLowerCase().includes('quota')) {
          throw new AiProviderError('AI_RATE_LIMITED', 'Limite de requisições da API Gemini atingido.', true);
        }
        if (msg.includes('503') || msg.includes('502') || msg.includes('500') || msg.toLowerCase().includes('fetch')) {
          throw new AiProviderError('AI_HTTP_ERROR', `Erro temporário na API Gemini: ${msg}`, true);
        }
        throw new AiProviderError('AI_HTTP_ERROR', `Erro na API Gemini: ${msg}`, false);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export class GeminiAiProvider implements AiProvider {
  readonly providerName = 'gemini';
  readonly modelName: string;
  private readonly config: AiConfig;
  private readonly client: GeminiClientLike | null;
  private readonly backoffBaseMs: number;

  constructor(
    config: AiConfig,
    customClient?: GeminiClientLike,
    backoffBaseMs = 300
  ) {
    this.config = config;
    this.modelName = config.model;
    this.backoffBaseMs = backoffBaseMs;
    if (customClient) {
      this.client = customClient;
    } else if (config.apiKey) {
      this.client = createSdkClient(config.apiKey);
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private async executeWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.client) {
      throw new AiProviderError(
        'AI_NOT_CONFIGURED',
        'GEMINI_API_KEY não configurada no backend.'
      );
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        const retryable = err instanceof AiProviderError ? err.retryable : false;
        if (!retryable || attempt === this.config.maxRetries) {
          throw err;
        }
        await sleep(this.backoffBaseMs * Math.pow(2, attempt));
      }
    }
    throw lastErr;
  }

  async curateWordsBatch(words: string[]) {
    return this.executeWithRetry(async () => {
      const prompt = [
        'Você é um assistente de curadoria lexical para um jogo de palavras em português brasileiro.',
        'Analise as palavras abaixo sem inventar significados incertos. Se houver dúvida, marque uncertain=true.',
        'Categorias permitidas: common, uncommon, rare, regional, obsolete, ambiguous.',
        `Palavras: ${words.join(', ')}`,
      ].join('\n');

      const responseSchema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            word: { type: Type.STRING },
            definition: { type: Type.STRING },
            meaningPtBr: { type: Type.STRING },
            familiarity: { type: Type.INTEGER },
            category: { type: Type.STRING },
            rationale: { type: Type.STRING },
            notes: { type: Type.STRING },
            uncertain: { type: Type.BOOLEAN },
          },
          required: ['word', 'category', 'uncertain'],
        },
      };

      const { text, usage } = await this.client!.generateJson({
        model: this.config.model,
        prompt,
        responseSchema,
        timeoutMs: this.config.timeoutMs,
      });

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new AiProviderError('AI_INVALID_RESPONSE', 'Resposta JSON inválida do Gemini.');
      }

      try {
        const validated = validateWordCurationBatch(parsed, words);
        return { ...validated, usage };
      } catch (err) {
        throw new AiProviderError(
          'AI_INVALID_RESPONSE',
          err instanceof Error ? err.message : 'Schema inválido na resposta do Gemini.'
        );
      }
    });
  }

  async evaluateChallenge(input: ChallengeEvaluationInput) {
    return this.executeWithRetry(async () => {
      const prompt = [
        'Avalie a qualidade editorial deste desafio de escada de palavras em português brasileiro.',
        `Dificuldade: ${input.difficulty}`,
        `Palavra inicial: ${input.startWord}`,
        `Palavra-alvo: ${input.targetWord}`,
        `Distância ótima (BFS): ${input.optimalDistance}`,
        input.lexicalMetadata ? `Metadados: ${JSON.stringify(input.lexicalMetadata)}` : '',
        'Retorne JSON com familiarityScore (1-5), obscurityRisk (low|medium|high), frustrationRisk (low|medium|high), recommendation (approve|review|reject) e rationale.',
      ]
        .filter(Boolean)
        .join('\n');

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          familiarityScore: { type: Type.INTEGER },
          obscurityRisk: { type: Type.STRING },
          frustrationRisk: { type: Type.STRING },
          recommendation: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['obscurityRisk', 'frustrationRisk', 'recommendation'],
      };

      const { text, usage } = await this.client!.generateJson({
        model: this.config.model,
        prompt,
        responseSchema,
        timeoutMs: this.config.timeoutMs,
      });

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new AiProviderError('AI_INVALID_RESPONSE', 'Resposta JSON inválida do Gemini.');
      }

      try {
        const evaluation = validateChallengeEvaluation(parsed);
        return { evaluation, usage };
      } catch (err) {
        throw new AiProviderError(
          'AI_INVALID_RESPONSE',
          err instanceof Error ? err.message : 'Schema inválido na avaliação do Gemini.'
        );
      }
    });
  }
}
