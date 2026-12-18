const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

export class AdminAuthError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface DashboardData {
  words: {
    totalAnalyzed: number;
    pendingReview: number;
    approved: number;
    rejected: number;
    uncertain: number;
  };
  challenges: {
    totalEvaluated: number;
    recommendations: { approve: number; review: number; reject: number };
  };
  tokens: {
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
  };
  recentActivities: Array<{
    id: number;
    action: string;
    targetType: string;
    targetId: string;
    details: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export interface AdminWordCurationRow {
  id: number;
  wordId: number;
  definition: string | null;
  meaningPtBr: string | null;
  familiarity: number | null;
  category: string;
  rationale: string | null;
  notes: string | null;
  provider: string;
  model: string;
  reviewStatus: 'pending_review' | 'approved' | 'rejected';
  uncertain: boolean;
  promptTokens: number | null;
  outputTokens: number | null;
  analyzedAt: string;
  word: {
    id: number;
    canonical: string;
    length: number;
    status: string;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ChallengeEvalRow {
  id: number;
  difficulty: string;
  startWord: string;
  targetWord: string;
  optimalDistance: number;
  familiarityScore: number | null;
  obscurityRisk: string;
  frustrationRisk: string;
  recommendation: string;
  rationale: string | null;
  provider: string;
  model: string;
  promptTokens: number | null;
  outputTokens: number | null;
  analyzedAt: string;
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 503) {
    throw new AdminAuthError(
      data?.code ?? 'UNAUTHORIZED',
      data?.message ?? 'Sessão administrativa inválida ou expirada.'
    );
  }
  if (!res.ok) {
    throw new Error(data?.message ?? 'Erro na operação administrativa.');
  }
  return data as T;
}

export async function adminCheckSessionApi(): Promise<boolean> {
  try {
    await adminFetch('/api/v1/admin/auth/session');
    return true;
  } catch (err) {
    if (err instanceof AdminAuthError && err.code === 'ADMIN_DISABLED') {
      throw err;
    }
    return false;
  }
}

export async function adminLoginApi(adminKey: string): Promise<void> {
  await adminFetch('/api/v1/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ adminKey }),
  });
}

export async function adminLogoutApi(): Promise<void> {
  await adminFetch('/api/v1/admin/auth/logout', { method: 'POST' });
}

export async function fetchDashboardApi(): Promise<DashboardData> {
  return adminFetch<DashboardData>('/api/v1/admin/dashboard');
}

export async function fetchCurationsApi(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  return adminFetch<PaginatedResponse<AdminWordCurationRow>>(
    `/api/v1/admin/ai/curations?${sp.toString()}`
  );
}

export async function updateCurationApi(
  id: number,
  body: Partial<{
    definition: string | null;
    meaningPtBr: string | null;
    category: string;
    familiarity: number | null;
    notes: string | null;
    uncertain: boolean;
    reviewStatus: 'pending_review' | 'approved' | 'rejected';
  }>
) {
  return adminFetch<{ item: AdminWordCurationRow }>(`/api/v1/admin/ai/curations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export async function fetchChallengeEvaluationsApi(
  params: Record<string, string | number | undefined>
) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  return adminFetch<PaginatedResponse<ChallengeEvalRow>>(
    `/api/v1/admin/ai/challenge-evaluations?${sp.toString()}`
  );
}

export async function runCurationBatchApi(body: {
  count?: number;
  wordLength?: number;
  words?: string[];
  forceReprocess?: boolean;
}) {
  return adminFetch<{
    requested: number;
    fromCacheOrDb: number;
    processedByAi: number;
    failedBatches: number;
    errors: string[];
    totalPromptTokens: number;
    totalOutputTokens: number;
  }>('/api/v1/admin/ai/curate-words', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
