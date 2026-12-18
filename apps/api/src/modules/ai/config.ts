export interface AiConfig {
  provider: 'gemini';
  apiKey: string;
  model: string;
  timeoutMs: number;
  batchSize: number;
  maxConcurrency: number;
  maxRetries: number;
  adminApiKey: string;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  return {
    provider: 'gemini',
    apiKey: (env.GEMINI_API_KEY ?? '').trim(),
    model: (env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite',
    timeoutMs: Math.max(1000, Number(env.GEMINI_TIMEOUT_MS ?? 15000)),
    batchSize: Math.min(50, Math.max(1, Number(env.AI_BATCH_SIZE ?? 10))),
    maxConcurrency: Math.min(5, Math.max(1, Number(env.AI_MAX_CONCURRENCY ?? 2))),
    maxRetries: Math.min(5, Math.max(0, Number(env.AI_MAX_RETRIES ?? 2))),
    adminApiKey: (env.ADMIN_API_KEY ?? '').trim(),
  };
}
