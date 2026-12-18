import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Cpu,
  Edit3,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdminAuthError,
  adminCheckSessionApi,
  adminLoginApi,
  adminLogoutApi,
  fetchChallengeEvaluationsApi,
  fetchCurationsApi,
  fetchDashboardApi,
  runCurationBatchApi,
  updateCurationApi,
  type AdminWordCurationRow,
  type ChallengeEvalRow,
  type DashboardData,
} from '../services/adminApi';

type AdminTab = 'dashboard' | 'words' | 'challenges' | 'run';

const CATEGORIES = ['common', 'uncommon', 'rare', 'regional', 'obsolete', 'ambiguous'];

export const AdminApp: React.FC<{ onBackToGame: () => void }> = ({ onBackToGame }) => {
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated' | 'disabled'>('checking');
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dashboard
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');

  // Gestão de palavras
  const [wordsData, setWordsData] = useState<{
    items: AdminWordCurationRow[];
    total: number;
    page: number;
    totalPages: number;
  }>({ items: [], total: 0, page: 1, totalPages: 1 });
  const [wordFilters, setWordFilters] = useState({
    search: '',
    category: '',
    familiarity: '',
    reviewStatus: '',
    uncertain: '',
    sortBy: 'analyzedAt',
    sortDir: 'desc',
    page: 1,
  });
  const [wordsLoading, setWordsLoading] = useState(false);
  const [editingWord, setEditingWord] = useState<AdminWordCurationRow | null>(null);
  const [confirmReject, setConfirmReject] = useState<AdminWordCurationRow | null>(null);
  const [wordActionMsg, setWordActionMsg] = useState('');

  // Desafios
  const [challengesData, setChallengesData] = useState<{
    items: ChallengeEvalRow[];
    total: number;
    page: number;
    totalPages: number;
  }>({ items: [], total: 0, page: 1, totalPages: 1 });
  const [challengeFilters, setChallengeFilters] = useState({
    search: '',
    recommendation: '',
    difficulty: '',
    page: 1,
  });
  const [challengesLoading, setChallengesLoading] = useState(false);

  // Executar curadoria
  const [batchCount, setBatchCount] = useState('5');
  const [batchWordLength, setBatchWordLength] = useState('');
  const [batchCustomWords, setBatchCustomWords] = useState('');
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResult, setBatchResult] = useState<{
    requested: number;
    fromCacheOrDb: number;
    processedByAi: number;
    failedBatches: number;
    errors: string[];
    totalPromptTokens: number;
    totalOutputTokens: number;
  } | null>(null);

  const handleAuthError = useCallback((err: unknown) => {
    if (err instanceof AdminAuthError) {
      if (err.code === 'ADMIN_DISABLED') {
        setAuthState('disabled');
      } else {
        setAuthState('unauthenticated');
        setLoginError(err.message);
      }
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    adminCheckSessionApi()
      .then((ok) => setAuthState(ok ? 'authenticated' : 'unauthenticated'))
      .catch((err) => {
        if (!handleAuthError(err)) setAuthState('unauthenticated');
      });
  }, [handleAuthError]);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    setGlobalError('');
    try {
      const data = await fetchDashboardApi();
      setDashboard(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao carregar dashboard.');
      }
    } finally {
      setDashLoading(false);
    }
  }, [handleAuthError]);

  const loadWords = useCallback(async () => {
    setWordsLoading(true);
    setGlobalError('');
    try {
      const res = await fetchCurationsApi({
        ...wordFilters,
        pageSize: 10,
      });
      setWordsData({
        items: res.items,
        total: res.total,
        page: res.page,
        totalPages: res.totalPages,
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao carregar palavras.');
      }
    } finally {
      setWordsLoading(false);
    }
  }, [wordFilters, handleAuthError]);

  const loadChallenges = useCallback(async () => {
    setChallengesLoading(true);
    setGlobalError('');
    try {
      const res = await fetchChallengeEvaluationsApi({
        ...challengeFilters,
        pageSize: 10,
      });
      setChallengesData({
        items: res.items,
        total: res.total,
        page: res.page,
        totalPages: res.totalPages,
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao carregar desafios.');
      }
    } finally {
      setChallengesLoading(false);
    }
  }, [challengeFilters, handleAuthError]);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    if (tab === 'dashboard') loadDashboard();
    else if (tab === 'words') loadWords();
    else if (tab === 'challenges') loadChallenges();
  }, [authState, tab, loadDashboard, loadWords, loadChallenges]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');
    try {
      await adminLoginApi(adminKeyInput);
      setAdminKeyInput('');
      setAuthState('authenticated');
    } catch (err) {
      if (!handleAuthError(err)) {
        setLoginError(err instanceof Error ? err.message : 'Falha na autenticação.');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await adminLogoutApi().catch(() => {});
    setAuthState('unauthenticated');
  };

  const handleReviewAction = async (
    row: AdminWordCurationRow,
    status: 'approved' | 'rejected' | 'pending_review'
  ) => {
    setWordActionMsg('');
    try {
      await updateCurationApi(row.id, { reviewStatus: status });
      setConfirmReject(null);
      setWordActionMsg(`Curadoria de ${row.word.canonical} atualizada para "${status}".`);
      await loadWords();
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao atualizar curadoria.');
      }
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWord) return;
    try {
      await updateCurationApi(editingWord.id, {
        definition: editingWord.definition,
        meaningPtBr: editingWord.meaningPtBr,
        category: editingWord.category,
        familiarity: editingWord.familiarity,
        notes: editingWord.notes,
        uncertain: editingWord.uncertain,
      });
      setWordActionMsg(`Metadados de ${editingWord.word.canonical} salvos.`);
      setEditingWord(null);
      await loadWords();
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao salvar edição.');
      }
    }
  };

  const handleRunBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchRunning(true);
    setBatchResult(null);
    setGlobalError('');
    try {
      const customList = batchCustomWords
        .split(/[\s,;]+/)
        .map((w) => w.trim())
        .filter(Boolean);

      const res = await runCurationBatchApi(
        customList.length > 0
          ? { words: customList }
          : {
              count: Math.min(50, Math.max(1, Number(batchCount) || 5)),
              wordLength: batchWordLength ? Number(batchWordLength) : undefined,
            }
      );
      setBatchResult(res);
    } catch (err) {
      if (!handleAuthError(err)) {
        setGlobalError(err instanceof Error ? err.message : 'Erro ao executar curadoria.');
      }
    } finally {
      setBatchRunning(false);
    }
  };

  if (authState === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (authState === 'disabled') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="max-w-md rounded-2xl border border-amber-300 bg-white p-6 text-center shadow-sm dark:border-amber-800 dark:bg-slate-900">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 text-xl font-extrabold">Painel Administrativo Desabilitado</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Configure a variável <code className="font-mono">ADMIN_API_KEY</code> no arquivo{' '}
            <code className="font-mono">.env</code> do backend para habilitar o acesso administrativo.
          </p>
          <button
            type="button"
            onClick={onBackToGame}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao jogo
          </button>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-extrabold">Acesso Administrativo</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chegar na Palavra — Curadoria Lexical
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-key-input" className="block text-sm font-semibold">
                Chave administrativa
              </label>
              <input
                id="admin-key-input"
                type="password"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                required
                placeholder="Digite a ADMIN_API_KEY"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {loginError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isLoggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
              Entrar no painel
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToGame}
            className="mt-4 flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao jogo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sidebar Desktop + Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 transform border-r border-slate-200 bg-white p-4 transition-transform dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 font-mono text-sm font-bold text-white">
              C
            </span>
            <span className="text-sm font-extrabold">Admin Curadoria</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1 lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-6 space-y-1">
          {(
            [
              ['dashboard', 'Dashboard', LayoutDashboard],
              ['words', 'Curadoria de Palavras', BookOpen],
              ['challenges', 'Avaliação de Desafios', Sparkles],
              ['run', 'Executar Curadoria', Cpu],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                tab === id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>

        <div className="mt-8 space-y-1 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onBackToGame}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao jogo
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <div className="flex-1 overflow-x-hidden">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-1.5"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold">Painel Administrativo</span>
          <span className="w-8" />
        </header>

        <main className="mx-auto max-w-6xl p-4 sm:p-6">
          {globalError && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              {globalError}
            </div>
          )}

          {/* DASHBOARD */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h1 className="text-2xl font-extrabold">Dashboard de Curadoria</h1>
                <button
                  type="button"
                  onClick={loadDashboard}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-800 dark:bg-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Atualizar
                </button>
              </div>

              {dashLoading || !dashboard ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {[
                      ['Analisadas (IA)', dashboard.words.totalAnalyzed],
                      ['Aguardando revisão', dashboard.words.pendingReview],
                      ['Aprovadas (curadoria)', dashboard.words.approved],
                      ['Rejeitadas', dashboard.words.rejected],
                      ['Incertas', dashboard.words.uncertain],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <span className="text-xs font-semibold text-slate-500">{label}</span>
                        <p className="mt-1 font-mono text-2xl font-extrabold">{val}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                        Avaliações de Desafios
                      </h2>
                      <p className="mt-2 font-mono text-2xl font-extrabold">
                        {dashboard.challenges.totalEvaluated} avaliados
                      </p>
                      <div className="mt-3 flex gap-4 text-xs font-semibold">
                        <span className="text-emerald-600">
                          Aprovar: {dashboard.challenges.recommendations.approve}
                        </span>
                        <span className="text-amber-600">
                          Revisar: {dashboard.challenges.recommendations.review}
                        </span>
                        <span className="text-rose-600">
                          Rejeitar: {dashboard.challenges.recommendations.reject}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                        Consumo de Tokens (IA)
                      </h2>
                      <p className="mt-2 font-mono text-2xl font-extrabold">
                        {dashboard.tokens.totalTokens.toLocaleString('pt-BR')} tokens
                      </p>
                      <div className="mt-3 flex gap-4 text-xs text-slate-500">
                        <span>Prompt: {dashboard.tokens.totalPromptTokens}</span>
                        <span>Saída: {dashboard.tokens.totalOutputTokens}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                      Últimas atividades administrativas
                    </h2>
                    {dashboard.recentActivities.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-400">Nenhuma atividade registrada ainda.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                        {dashboard.recentActivities.map((act) => (
                          <li key={act.id} className="flex items-center justify-between py-2">
                            <span>
                              <strong className="font-semibold">{act.action}</strong> em{' '}
                              <code className="font-mono text-xs">{act.targetType}#{act.targetId}</code>
                            </span>
                            <span className="text-xs text-slate-400">
                              {new Date(act.createdAt).toLocaleString('pt-BR')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* GESTÃO DE PALAVRAS */}
          {tab === 'words' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-extrabold">Gestão de Curadoria Lexical</h1>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                A aprovação/rejeição nesta tela atualiza apenas o status editorial da curadoria (
                <code className="font-mono">WordCuration</code>) e não altera o dicionário ativo do motor (
                <code className="font-mono">Word.status</code>).
              </div>

              {wordActionMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {wordActionMsg}
                </div>
              )}

              {/* Filtros */}
              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3 lg:grid-cols-6">
                <input
                  type="text"
                  placeholder="Buscar palavra..."
                  value={wordFilters.search}
                  onChange={(e) => setWordFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  aria-label="Filtrar por categoria"
                  value={wordFilters.category}
                  onChange={(e) => setWordFilters((f) => ({ ...f, category: e.target.value, page: 1 }))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todas categorias</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por familiaridade"
                  value={wordFilters.familiarity}
                  onChange={(e) => setWordFilters((f) => ({ ...f, familiarity: e.target.value, page: 1 }))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Familiaridade</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por status"
                  value={wordFilters.reviewStatus}
                  onChange={(e) => setWordFilters((f) => ({ ...f, reviewStatus: e.target.value, page: 1 }))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todos status</option>
                  <option value="pending_review">Aguardando revisão</option>
                  <option value="approved">Aprovada</option>
                  <option value="rejected">Rejeitada</option>
                </select>
                <select
                  aria-label="Filtrar por incerteza"
                  value={wordFilters.uncertain}
                  onChange={(e) => setWordFilters((f) => ({ ...f, uncertain: e.target.value, page: 1 }))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Incerteza (todas)</option>
                  <option value="true">Somente incertas</option>
                  <option value="false">Somente seguras</option>
                </select>
                <select
                  aria-label="Ordenação"
                  value={`${wordFilters.sortBy}:${wordFilters.sortDir}`}
                  onChange={(e) => {
                    const [sortBy, sortDir] = e.target.value.split(':');
                    setWordFilters((f) => ({ ...f, sortBy, sortDir, page: 1 }));
                  }}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="analyzedAt:desc">Mais recentes</option>
                  <option value="analyzedAt:asc">Mais antigas</option>
                  <option value="familiarity:desc">Maior familiaridade</option>
                  <option value="familiarity:asc">Menor familiaridade</option>
                </select>
              </div>

              {wordsLoading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                </div>
              ) : wordsData.items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
                  Nenhuma curadoria encontrada com os filtros atuais.
                </div>
              ) : (
                <div className="space-y-3">
                  {wordsData.items.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-lg font-extrabold">{row.word.canonical}</span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">
                              {row.category}
                            </span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">
                              Fam: {row.familiarity ?? '-'}/5
                            </span>
                            {row.uncertain && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                                <AlertTriangle className="h-3 w-3" /> Incerta
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                            {row.definition ?? 'Sem definição'}
                          </p>
                          {row.meaningPtBr && (
                            <p className="mt-0.5 text-xs text-slate-500">{row.meaningPtBr}</p>
                          )}
                          <p className="mt-1.5 text-[11px] text-slate-400">
                            {row.provider}/{row.model} • {new Date(row.analyzedAt).toLocaleString('pt-BR')} • Status:{' '}
                            <strong className="text-slate-700 dark:text-slate-200">{row.reviewStatus}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReviewAction(row, 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" /> Aprovar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReject(row)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Rejeitar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingWord({ ...row })}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewAction(row, 'pending_review')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            Revisar depois
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Paginação */}
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>
                  Total: {wordsData.total} • Página {wordsData.page} de {wordsData.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={wordsData.page <= 1}
                    onClick={() => setWordFilters((f) => ({ ...f, page: f.page - 1 }))}
                    className="rounded-lg border px-3 py-1 disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={wordsData.page >= wordsData.totalPages}
                    onClick={() => setWordFilters((f) => ({ ...f, page: f.page + 1 }))}
                    className="rounded-lg border px-3 py-1 disabled:opacity-40"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* AVALIAÇÃO DE DESAFIOS */}
          {tab === 'challenges' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-extrabold">Avaliações de Desafios (IA)</h1>

              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Buscar palavra inicial/alvo..."
                  value={challengeFilters.search}
                  onChange={(e) =>
                    setChallengeFilters((f) => ({ ...f, search: e.target.value, page: 1 }))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  aria-label="Filtrar por recomendação"
                  value={challengeFilters.recommendation}
                  onChange={(e) =>
                    setChallengeFilters((f) => ({ ...f, recommendation: e.target.value, page: 1 }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todas recomendações</option>
                  <option value="approve">approve</option>
                  <option value="review">review</option>
                  <option value="reject">reject</option>
                </select>
                <select
                  aria-label="Filtrar por dificuldade"
                  value={challengeFilters.difficulty}
                  onChange={(e) =>
                    setChallengeFilters((f) => ({ ...f, difficulty: e.target.value, page: 1 }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todas dificuldades</option>
                  <option value="facil">Fácil</option>
                  <option value="medio">Médio</option>
                  <option value="dificil">Difícil</option>
                  <option value="expert">Expert</option>
                </select>
              </div>

              {challengesLoading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                </div>
              ) : challengesData.items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
                  Nenhuma avaliação de desafio encontrada.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-3">Desafio</th>
                        <th className="px-4 py-3">BFS Ótimo</th>
                        <th className="px-4 py-3">Recomendação</th>
                        <th className="px-4 py-3">Riscos (Obs/Frust)</th>
                        <th className="px-4 py-3">Modelo / Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {challengesData.items.map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-3 font-mono font-bold">
                            {c.startWord} → {c.targetWord}{' '}
                            <span className="block font-sans text-xs font-normal text-slate-400">
                              {c.difficulty}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono">{c.optimalDistance}</td>
                          <td className="px-4 py-3 font-semibold">{c.recommendation}</td>
                          <td className="px-4 py-3 text-xs">
                            {c.obscurityRisk} / {c.frustrationRisk}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {c.model} ({(c.promptTokens ?? 0) + (c.outputTokens ?? 0)} tok)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* EXECUTAR CURADORIA SOB DEMANDA */}
          {tab === 'run' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-extrabold">Executar Curadoria Sob Demanda</h1>

              <form
                onSubmit={handleRunBatch}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="batch-count" className="block text-sm font-semibold">
                      Quantidade de palavras (máx. 50)
                    </label>
                    <input
                      id="batch-count"
                      type="number"
                      min={1}
                      max={50}
                      value={batchCount}
                      onChange={(e) => setBatchCount(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-len" className="block text-sm font-semibold">
                      Tamanho das palavras (opcional)
                    </label>
                    <select
                      id="batch-len"
                      value={batchWordLength}
                      onChange={(e) => setBatchWordLength(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">Qualquer (4 a 7)</option>
                      <option value="4">4 letras (Fácil)</option>
                      <option value="5">5 letras (Médio)</option>
                      <option value="6">6 letras (Difícil)</option>
                      <option value="7">7 letras (Expert)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="batch-custom" className="block text-sm font-semibold">
                    Ou informe palavras específicas (opcional, separadas por vírgula/espaço)
                  </label>
                  <textarea
                    id="batch-custom"
                    rows={2}
                    value={batchCustomWords}
                    onChange={(e) => setBatchCustomWords(e.target.value)}
                    placeholder="Ex.: CASA, BOLA, PORTA"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <button
                  type="submit"
                  disabled={batchRunning}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {batchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Iniciar processamento
                </button>
              </form>

              {batchResult && (
                <div className="rounded-2xl border border-emerald-200 bg-white p-5 dark:border-emerald-900 dark:bg-slate-900">
                  <div className="flex items-center gap-2 text-emerald-600">
                    <CheckCircle2 className="h-5 w-5" />
                    <h2 className="font-bold">Resultado do Lote</h2>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>Solicitadas: <strong>{batchResult.requested}</strong></div>
                    <div>Processadas (IA): <strong>{batchResult.processedByAi}</strong></div>
                    <div>Cache / DB: <strong>{batchResult.fromCacheOrDb}</strong></div>
                    <div>Lotes com falha: <strong>{batchResult.failedBatches}</strong></div>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Tokens: {batchResult.totalPromptTokens} prompt / {batchResult.totalOutputTokens} saída
                  </p>
                  {batchResult.errors.length > 0 && (
                    <p className="mt-2 text-xs text-rose-600">{batchResult.errors.join(' | ')}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modal de Confirmação de Rejeição */}
      {confirmReject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 className="text-lg font-extrabold">Confirmar rejeição</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Deseja rejeitar a curadoria da palavra <strong className="font-mono">{confirmReject.word.canonical}</strong>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReject(null)}
                className="rounded-xl border px-4 py-2 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleReviewAction(confirmReject, 'rejected')}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white"
              >
                Confirmar rejeição
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição */}
      {editingWord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 className="text-lg font-extrabold">Editar {editingWord.word.canonical}</h2>
            <div>
              <label className="block text-xs font-bold">Definição</label>
              <input
                type="text"
                value={editingWord.definition ?? ''}
                onChange={(e) => setEditingWord({ ...editingWord, definition: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-bold">Significado PT-BR</label>
              <input
                type="text"
                value={editingWord.meaningPtBr ?? ''}
                onChange={(e) => setEditingWord({ ...editingWord, meaningPtBr: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold">Categoria</label>
                <select
                  value={editingWord.category}
                  onChange={(e) => setEditingWord({ ...editingWord, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold">Familiaridade (1-5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={editingWord.familiarity ?? 3}
                  onChange={(e) => setEditingWord({ ...editingWord, familiarity: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold">Observações</label>
              <textarea
                rows={2}
                value={editingWord.notes ?? ''}
                onChange={(e) => setEditingWord({ ...editingWord, notes: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingWord(null)} className="rounded-xl border px-4 py-2 text-sm font-semibold">
                Cancelar
              </button>
              <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">
                Salvar alterações
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
