import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Flag,
  Loader2,
  Moon,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Star,
  Sun,
  Trophy,
  Undo2,
  XCircle,
} from 'lucide-react';
import { DIFFICULTY_LIST, type DifficultyConfig } from '@chegar/game-engine';
import { WordTiles } from './components/WordTiles';
import { AdminApp } from './admin/AdminApp';
import {
  abandonGameApi,
  createGameApi,
  drawTargetApi,
  getGameApi,
  restartGameApi,
  submitMoveApi,
  undoMoveApi,
  validateStartWordApi,
  type PublicGame,
} from './services/api';

type Screen = 'home' | 'prepare' | 'game' | 'victory' | 'defeat';

export function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    window.location.pathname.startsWith('/admin')
  );
  const [screen, setScreen] = useState<Screen>('home');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyConfig>(DIFFICULTY_LIST[0]);

  // Estado da preparação
  const [startWordInput, setStartWordInput] = useState<string>('');
  const [validatedStartWord, setValidatedStartWord] = useState<string | null>(null);
  const [eligibleCount, setEligibleCount] = useState<number | null>(null);
  const [validationFeedback, setValidationFeedback] = useState<{
    type: 'idle' | 'error' | 'success';
    text: string;
  }>({ type: 'idle', text: '' });
  const [targetWord, setTargetWord] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);

  // Estado da partida ativa
  const [activeGame, setActiveGame] = useState<PublicGame | null>(null);
  const [moveInput, setMoveInput] = useState<string>('');
  const [moveError, setMoveError] = useState<string>('');
  const [isSubmittingMove, setIsSubmittingMove] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gameId = params.get('game');
    if (gameId) {
      getGameApi(gameId)
        .then((game) => {
          syncGameScreen(game);
          if (game.status === 'active') {
            setScreen('game');
          }
        })
        .catch(() => {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('game');
          window.history.replaceState({}, '', nextUrl);
        });
    }
  }, []);

  const invalidatePreparation = () => {
    setValidatedStartWord(null);
    setEligibleCount(null);
    setTargetWord(null);
    setValidationFeedback({ type: 'idle', text: '' });
  };

  const handleSelectDifficulty = (diff: DifficultyConfig) => {
    setSelectedDifficulty(diff);
    invalidatePreparation();
  };

  const handleValidateStartWord = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsValidating(true);
    setTargetWord(null);
    setValidatedStartWord(null);
    setEligibleCount(null);

    try {
      const res = await validateStartWordApi(startWordInput, selectedDifficulty.id);
      if (!res.valid || !res.canonical) {
        setValidationFeedback({ type: 'error', text: res.message });
        return;
      }

      setValidatedStartWord(res.canonical);
      setEligibleCount(res.eligibleCount ?? null);
      setValidationFeedback({
        type: 'success',
        text: `${res.message} (${res.eligibleCount ?? 0} destinos compatíveis encontrados)`,
      });
    } catch (err) {
      setValidationFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao validar palavra.',
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleDrawTarget = async () => {
    if (!validatedStartWord) return;
    setIsDrawing(true);
    try {
      const drawn = await drawTargetApi({
        startWord: validatedStartWord,
        difficulty: selectedDifficulty.id,
        previousTarget: targetWord ?? undefined,
      });
      setTargetWord(drawn.targetWord);
    } catch (err) {
      setValidationFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao sortear palavra-alvo.',
      });
    } finally {
      setIsDrawing(false);
    }
  };

  const handleStartGame = async () => {
    if (!validatedStartWord || !targetWord) return;
    setIsStarting(true);
    try {
      const game = await createGameApi({
        difficulty: selectedDifficulty.id,
        startWord: validatedStartWord,
        targetWord,
      });
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('game', game.id);
      window.history.replaceState({}, '', nextUrl);
      setActiveGame(game);
      setMoveInput('');
      setMoveError('');
      setScreen('game');
    } catch (err) {
      setValidationFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível iniciar a partida.',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const syncGameScreen = (game: PublicGame) => {
    setActiveGame(game);
    if (game.status === 'won') {
      setScreen('victory');
    } else if (game.status === 'lost' || game.status === 'abandoned') {
      setScreen('defeat');
    }
  };

  const handleSubmitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGame) return;
    setIsSubmittingMove(true);
    setMoveError('');

    try {
      const res = await submitMoveApi(activeGame.id, moveInput);
      if (!res.accepted) {
        // Mantém o texto digitado em caso de erro para facilitar correção
        setMoveError(res.error?.message ?? 'Jogada inválida.');
        setActiveGame(res.game);
        return;
      }
      setMoveInput('');
      syncGameScreen(res.game);
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Erro ao enviar jogada.');
    } finally {
      setIsSubmittingMove(false);
    }
  };

  const handleUndo = async () => {
    if (!activeGame || activeGame.jumpsUsed === 0) return;
    setMoveError('');
    const game = await undoMoveApi(activeGame.id);
    setActiveGame(game);
  };

  const handleRestart = async () => {
    if (!activeGame) return;
    setMoveError('');
    setMoveInput('');
    const game = await restartGameApi(activeGame.id);
    setActiveGame(game);
  };

  const handleAbandon = async () => {
    if (!activeGame) return;
    const game = await abandonGameApi(activeGame.id);
    syncGameScreen(game);
  };

  const handleNewChallenge = () => {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('game');
    window.history.replaceState({}, '', nextUrl);
    setActiveGame(null);
    setMoveInput('');
    setMoveError('');
    setTargetWord(null);
    setScreen('prepare');
  };

  if (isAdminRoute) {
    return (
      <AdminApp
        onBackToGame={() => {
          window.history.pushState({}, '', '/');
          setIsAdminRoute(false);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="flex items-center gap-2.5 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 font-mono text-lg font-bold text-white shadow-sm">
              C
            </span>
            <div>
              <span className="block text-base font-extrabold tracking-tight sm:text-lg">
                Chegar na Palavra
              </span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Escada de palavras em português
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/admin');
                setIsAdminRoute(true);
              }}
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        {/* TELA 1: INICIAL E SELEÇÃO DE DIFICULDADE */}
        {screen === 'home' && (
          <section aria-labelledby="home-title" className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Escada de Palavras
              </div>
              <h1 id="home-title" className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Transforme uma palavra na outra, uma letra por vez.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                Escolha a dificuldade, digite sua palavra inicial e sorteie um destino alcançável.
                Cada passo deve formar uma palavra real em português.
              </p>

              <div className="mt-5 flex justify-center">
                <div className="flex flex-col items-center gap-2">
                  <WordTiles word="SINO" variant="start" size="sm" />
                  <span className="text-xs font-semibold text-slate-400">↓ 1 letra por passo</span>
                  <WordTiles word="SONO" previousWord="SINO" size="sm" />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Selecione a dificuldade
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DIFFICULTY_LIST.map((diff) => {
                  const isSelected = selectedDifficulty.id === diff.id;
                  return (
                    <button
                      key={diff.id}
                      type="button"
                      onClick={() => handleSelectDifficulty(diff)}
                      aria-pressed={isSelected}
                      className={`flex flex-col items-start rounded-2xl border-2 p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50/70 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-base font-bold">{diff.label}</span>
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {diff.wordLength} letras
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                        Limite de{' '}
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">
                          {diff.maxJumps} saltos
                        </strong>
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setScreen('prepare')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:w-auto"
              >
                Continuar para preparação
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {/* TELA 2: PREPARAÇÃO DO DESAFIO */}
        {screen === 'prepare' && (
          <section aria-labelledby="prepare-title" className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 id="prepare-title" className="text-xl font-extrabold sm:text-2xl">
                  Preparação do desafio
                </h1>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {selectedDifficulty.label} • {selectedDifficulty.wordLength} letras • máx.{' '}
                  {selectedDifficulty.maxJumps} saltos
                </span>
              </div>

              <form onSubmit={handleValidateStartWord} className="mt-5 space-y-3">
                <label htmlFor="start-word-input" className="block text-sm font-semibold">
                  Digite a palavra inicial
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="start-word-input"
                    type="text"
                    value={startWordInput}
                    onChange={(e) => {
                      setStartWordInput(e.target.value.toUpperCase());
                      invalidatePreparation();
                    }}
                    placeholder={`Ex.: ${selectedDifficulty.wordLength === 4 ? 'SINO' : 'FONTE'}`}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={isValidating}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    {isValidating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Validar palavra
                  </button>
                </div>

                {validationFeedback.type !== 'idle' && (
                  <p
                    role="alert"
                    className={`text-xs font-medium sm:text-sm ${
                      validationFeedback.type === 'error'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {validationFeedback.text}
                  </p>
                )}
              </form>

              <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold">Palavra-alvo (destino)</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {eligibleCount !== null
                        ? `${eligibleCount} destinos elegíveis disponíveis.`
                        : 'Sorteada pelo sistema após validar a palavra inicial.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDrawTarget}
                    disabled={!validatedStartWord || isDrawing}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {isDrawing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {targetWord ? 'Sortear outra' : 'Sortear palavra final'}
                  </button>
                </div>

                <div className="mt-4 flex min-h-20 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-950/50">
                  {targetWord ? (
                    <WordTiles word={targetWord} variant="target" size="md" />
                  ) : (
                    <span className="text-xs font-medium text-slate-400">
                      Valide a palavra inicial para habilitar o sorteio do destino.
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  onClick={() => setScreen('home')}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={handleStartGame}
                  disabled={!validatedStartWord || !targetWord || isStarting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isStarting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Iniciar partida
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TELA 3: PARTIDA REAL */}
        {screen === 'game' && activeGame && (
          <section aria-labelledby="game-title" className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Palavra-alvo
                  </span>
                  <div className="mt-1">
                    <WordTiles word={activeGame.targetWord} variant="target" size="sm" />
                  </div>
                </div>

                <div className="text-right">
                  <span
                    id="game-title"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-400"
                  >
                    Saltos utilizados
                  </span>
                  <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                    {activeGame.jumpsUsed}{' '}
                    <span className="text-sm font-semibold text-slate-400">
                      / {activeGame.maxJumps}
                    </span>
                  </span>
                </div>
              </div>

              {/* Escada */}
              <div className="my-6 space-y-2.5">
                {activeGame.ladder.map((word, idx) => (
                  <div key={`${word}-${idx}`} className="flex items-center justify-between gap-3">
                    <span className="w-12 font-mono text-xs font-semibold text-slate-400">
                      {idx === 0 ? 'Início' : `#${idx}`}
                    </span>
                    <WordTiles
                      word={word}
                      previousWord={idx > 0 ? activeGame.ladder[idx - 1] : undefined}
                      variant={
                        idx === 0
                          ? 'start'
                          : idx === activeGame.ladder.length - 1
                            ? 'current'
                            : 'step'
                      }
                      size="md"
                    />
                    <span className="w-12" />
                  </div>
                ))}
              </div>

              {/* Entrada da próxima palavra */}
              <form onSubmit={handleSubmitMove} className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <label htmlFor="move-input" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Próxima palavra ({activeGame.wordLength} letras)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="move-input"
                    type="text"
                    value={moveInput}
                    onChange={(e) => {
                      setMoveInput(e.target.value.toUpperCase());
                      setMoveError('');
                    }}
                    placeholder="Digite trocando 1 letra"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingMove}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {isSubmittingMove ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden="true" />
                    )}
                    Enviar
                  </button>
                </div>

                {moveError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400 sm:text-sm">
                    {moveError}
                  </p>
                )}
              </form>

              {/* Controles */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={activeGame.jumpsUsed === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Desfazer
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  disabled={activeGame.jumpsUsed === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reiniciar
                </button>
                <button
                  type="button"
                  onClick={handleAbandon}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Desistir
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TELA 4: VITÓRIA */}
        {screen === 'victory' && activeGame && (
          <section aria-labelledby="victory-title" className="space-y-5">
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm dark:border-emerald-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <Trophy className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 id="victory-title" className="mt-4 text-2xl font-extrabold">
                Você chegou na palavra!
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {activeGame.startWord} → {activeGame.targetWord} concluído em{' '}
                <strong>{activeGame.jumpsUsed} saltos</strong>
                {activeGame.optimalDistance !== null && ` (ótimo: ${activeGame.optimalDistance})`}
              </p>

              <div
                className="mt-4 flex justify-center gap-1.5 text-amber-400"
                aria-label={`Avaliação: ${activeGame.stars ?? 1} de 3 estrelas`}
              >
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`h-6 w-6 ${n <= (activeGame.stars ?? 1) ? 'fill-current' : 'text-slate-300 dark:text-slate-700'}`}
                  />
                ))}
              </div>

              <div className="mt-6 space-y-2">
                {activeGame.ladder.map((word, idx) => (
                  <WordTiles
                    key={`${word}-${idx}`}
                    word={word}
                    previousWord={idx > 0 ? activeGame.ladder[idx - 1] : undefined}
                    variant={
                      idx === 0
                        ? 'start'
                        : idx === activeGame.ladder.length - 1
                          ? 'target'
                          : 'step'
                    }
                    size="sm"
                  />
                ))}
              </div>

              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={handleNewChallenge}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Novo desafio
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TELA 5: DERROTA */}
        {screen === 'defeat' && activeGame && (
          <section aria-labelledby="defeat-title" className="space-y-5">
            <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
                <XCircle className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 id="defeat-title" className="mt-4 text-2xl font-extrabold">
                {activeGame.status === 'abandoned'
                  ? 'Partida encerrada'
                  : 'Limite de saltos atingido'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Você utilizou {activeGame.jumpsUsed} de {activeGame.maxJumps} saltos disponíveis
                tentando chegar em <strong>{activeGame.targetWord}</strong>.
              </p>

              <div className="mt-6 space-y-2">
                {activeGame.ladder.map((word, idx) => (
                  <WordTiles
                    key={`${word}-${idx}`}
                    word={word}
                    previousWord={idx > 0 ? activeGame.ladder[idx - 1] : undefined}
                    variant={idx === 0 ? 'start' : 'step'}
                    size="sm"
                  />
                ))}
              </div>

              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={handleNewChallenge}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Tentar novo desafio
                </button>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
