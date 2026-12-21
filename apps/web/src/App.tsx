import React, { useEffect, useState } from 'react';
import {
  Flag,
  HelpCircle,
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
  Users,
  Volume2,
  VolumeX,
  XCircle,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  DoorOpen,
} from 'lucide-react';
import { DIFFICULTY_LIST, type DifficultyConfig } from '@chegar/game-engine';
import { WordTiles } from './components/WordTiles';
import { TutorialModal, TUTORIAL_STORAGE_KEY } from './components/TutorialModal';
import { PlayerAvatar } from './components/PlayerAvatar';
import { PlayerProfileModal } from './components/PlayerProfileModal';
import { ConfettiBurst } from './components/ConfettiBurst';
import {
  CreateRoomView,
  JoinRoomView,
  RoomLobbyView,
} from './components/MultiplayerViews';
import { MultiplayerGameView } from './components/MultiplayerGameView';
import { DuelGameView } from './components/DuelGameView';
import {
  getRoomDuelApi,
  startDuelApi,
  subscribeDuelEvents,
  type PublicDuelMatch,
} from './services/duelApi';
import { AdminApp } from './admin/AdminApp';
import {
  getMyProfileApi,
  getStoredPlayerToken,
  type PublicPlayer,
} from './services/playerApi';
import {
  getRoomApi,
  joinRoomApi,
  subscribeRoomEvents,
  type PublicRoom,
} from './services/roomApi';
import {
  getRoomMultiplayerGameApi,
  startMultiplayerGameApi,
  startNewSeriesApi,
  startNextRoundApi,
  subscribeMultiplayerGameEvents,
  type PublicMultiplayerGame,
} from './services/multiplayerApi';
import {
  getInitialSoundEnabled,
  persistSoundEnabled,
  playClickSound,
  playErrorSound,
  playSuccessSound,
  playVictorySound,
} from './utils/sound';
import {
  abandonGameApi,
  createGameApi,
  drawTargetApi,
  getGameApi,
  restartGameApi,
  submitMoveApi,
  undoMoveApi,
  validateCustomChallengeApi,
  validateStartWordApi,
  type PublicGame,
} from './services/api';

type Screen =
  | 'home'
  | 'prepare'
  | 'game'
  | 'victory'
  | 'defeat'
  | 'room_create'
  | 'room_join'
  | 'room_lobby'
  | 'multiplayer_game'
  | 'duel_game';
type ChallengeMode = 'auto' | 'custom';

function extractInviteCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{5})\/?$/i);
  return match ? match[1].toUpperCase() : null;
}

export function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    window.location.pathname.startsWith('/admin')
  );
  const [screen, setScreen] = useState<Screen>('home');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getInitialSoundEnabled());
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);
  const [playerProfile, setPlayerProfile] = useState<PublicPlayer | null>(null);
  const [profileModalMode, setProfileModalMode] = useState<'create' | 'edit' | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    extractInviteCodeFromPath()
  );
  const [activeRoom, setActiveRoom] = useState<PublicRoom | null>(null);
  const [activeMultiplayerGame, setActiveMultiplayerGame] = useState<PublicMultiplayerGame | null>(null);
  const [activeDuel, setActiveDuel] = useState<PublicDuelMatch | null>(null);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [roomNotice, setRoomNotice] = useState<string>('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyConfig>(DIFFICULTY_LIST[0]);

  // Estado da preparação
  const [challengeMode, setChallengeMode] = useState<ChallengeMode>('auto');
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

  // Estado do modo personalizado
  const [customStartInput, setCustomStartInput] = useState<string>('');
  const [customTargetInput, setCustomTargetInput] = useState<string>('');
  const [customFeedback, setCustomFeedback] = useState<{
    type: 'idle' | 'error' | 'success';
    field?: 'startWord' | 'targetWord' | 'pair';
    text: string;
    validatedPair?: { startWord: string; targetWord: string };
  }>({ type: 'idle', text: '' });
  const [isValidatingCustom, setIsValidatingCustom] = useState<boolean>(false);

  // Estado da partida ativa
  const [activeGame, setActiveGame] = useState<PublicGame | null>(null);
  const [moveInput, setMoveInput] = useState<string>('');
  const [moveError, setMoveError] = useState<string>('');
  const [moveSuccess, setMoveSuccess] = useState<string>('');
  const [isSubmittingMove, setIsSubmittingMove] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (isAdminRoute) return;
    const hasGameParam = new URLSearchParams(window.location.search).has('game');
    const hasToken = Boolean(getStoredPlayerToken());

    if (!hasToken) {
      if (!hasGameParam) {
        setProfileModalMode('create');
      }
      return;
    }

    getMyProfileApi()
      .then((profile) => {
        if (profile) {
          setPlayerProfile(profile);
          try {
            if (!hasGameParam && window.localStorage.getItem(TUTORIAL_STORAGE_KEY) !== 'true') {
              setIsTutorialOpen(true);
            }
          } catch {
            // Ignora erro de storage
          }
        } else if (!hasGameParam) {
          setProfileModalMode('create');
        }
      })
      .catch(() => {
        // Mantém jogo individual utilizável mesmo se a API falhar momentaneamente
      });
  }, [isAdminRoute]);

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

  useEffect(() => {
    if (!playerProfile || !pendingInviteCode) return;
    const code = pendingInviteCode;
    setPendingInviteCode(null);
    joinRoomApi(code)
      .then(async (room) => {
        setActiveRoom(room);
        setRoomNotice('');
        if (room.status === 'in_progress') {
          const mpGame = await getRoomMultiplayerGameApi(room.code);
          setActiveMultiplayerGame(mpGame);
          setScreen('multiplayer_game');
        } else {
          setScreen('room_lobby');
        }
        window.history.replaceState({}, '', `/room/${room.code}`);
      })
      .catch(async () => {
        // Se a sala já estiver in_progress e o jogador já for participante, tenta recuperar a partida
        try {
          const room = await getRoomApi(code);
          if (room.status === 'in_progress') {
            try {
              const duel = await getRoomDuelApi(room.code);
              setActiveRoom(room);
              setActiveDuel(duel);
              setScreen('duel_game');
              return;
            } catch {
              const mpGame = await getRoomMultiplayerGameApi(room.code);
              setActiveRoom(room);
              setActiveMultiplayerGame(mpGame);
              setScreen('multiplayer_game');
              return;
            }
          }
        } catch {
          // Segue para tela de entrada
        }
        setScreen('room_join');
      });
  }, [playerProfile, pendingInviteCode]);

  useEffect(() => {
    if (screen !== 'room_lobby' || !activeRoom || !playerProfile) {
      if (screen !== 'multiplayer_game' && screen !== 'duel_game') setSseConnected(false);
      return;
    }

    const unsubscribe = subscribeRoomEvents(activeRoom.code, {
      onRoom: (updatedRoom) => {
        setActiveRoom(updatedRoom);
        if (updatedRoom.status === 'in_progress') {
          void getRoomDuelApi(updatedRoom.code)
            .then((duel) => {
              setActiveDuel(duel);
              setScreen('duel_game');
            })
            .catch(() => {
              void getRoomMultiplayerGameApi(updatedRoom.code)
                .then((mpGame) => {
                  setActiveMultiplayerGame(mpGame);
                  setScreen('multiplayer_game');
                })
                .catch(() => {});
            });
        }
      },
      onCancelled: () => {
        setActiveRoom(null);
        setRoomNotice('A sala foi encerrada pelo anfitrião.');
        setScreen('home');
        window.history.replaceState({}, '', '/');
      },
      onConnectionChange: (connected) => {
        setSseConnected(connected);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [screen, activeRoom?.code, playerProfile?.id]);

  useEffect(() => {
    if (screen !== 'duel_game' || !activeDuel || !playerProfile) {
      return;
    }

    const unsubscribe = subscribeDuelEvents(activeDuel.id, {
      onDuel: (updatedDuel, eventName) => {
        setActiveDuel(updatedDuel);
        if (eventName === 'duel_finished') {
          playVictorySound(soundEnabled);
        } else if (eventName === 'duel_player_solved' || eventName === 'duel_round_started') {
          playSuccessSound(soundEnabled);
        }
      },
      onConnectionChange: (connected) => {
        setSseConnected(connected);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [screen, activeDuel?.id, playerProfile?.id, soundEnabled]);

  useEffect(() => {
    if (screen !== 'multiplayer_game' || !activeMultiplayerGame || !playerProfile) {
      return;
    }

    const unsubscribe = subscribeMultiplayerGameEvents(activeMultiplayerGame.id, {
      onGame: (updatedGame, eventName) => {
        setActiveMultiplayerGame(updatedGame);
        if (eventName === 'game_won') {
          playVictorySound(soundEnabled);
        } else if (eventName === 'move_submitted') {
          playSuccessSound(soundEnabled);
        }
      },
      onConnectionChange: (connected) => {
        setSseConnected(connected);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [screen, activeMultiplayerGame?.id, playerProfile?.id, soundEnabled]);

  const enterRoomLobby = (room: PublicRoom) => {
    setActiveRoom(room);
    setRoomNotice('');
    setScreen('room_lobby');
    window.history.replaceState({}, '', `/room/${room.code}`);
  };

  const leaveRoomLobbyToHome = () => {
    setActiveRoom(null);
    setScreen('home');
    window.history.replaceState({}, '', '/');
  };

  const invalidatePreparation = () => {
    setValidatedStartWord(null);
    setEligibleCount(null);
    setTargetWord(null);
    setValidationFeedback({ type: 'idle', text: '' });
    setCustomFeedback({ type: 'idle', text: '' });
  };

  const handleValidateCustomChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsValidatingCustom(true);
    setCustomFeedback({ type: 'idle', text: '' });

    try {
      const res = await validateCustomChallengeApi({
        difficulty: selectedDifficulty.id,
        startWord: customStartInput,
        targetWord: customTargetInput,
      });

      if (!res.valid || !res.startWord || !res.targetWord) {
        setCustomFeedback({
          type: 'error',
          field: res.field ?? 'pair',
          text: res.message,
        });
        return;
      }

      setCustomFeedback({
        type: 'success',
        text: res.message,
        validatedPair: {
          startWord: res.startWord,
          targetWord: res.targetWord,
        },
      });
    } catch (err) {
      setCustomFeedback({
        type: 'error',
        field: 'pair',
        text: err instanceof Error ? err.message : 'Erro ao validar desafio personalizado.',
      });
    } finally {
      setIsValidatingCustom(false);
    }
  };

  const handleStartCustomGame = async () => {
    setIsStarting(true);
    try {
      let pair = customFeedback.validatedPair;
      if (!pair) {
        const res = await validateCustomChallengeApi({
          difficulty: selectedDifficulty.id,
          startWord: customStartInput,
          targetWord: customTargetInput,
        });
        if (!res.valid || !res.startWord || !res.targetWord) {
          setCustomFeedback({
            type: 'error',
            field: res.field ?? 'pair',
            text: res.message,
          });
          return;
        }
        pair = { startWord: res.startWord, targetWord: res.targetWord };
      }

      const game = await createGameApi({
        difficulty: selectedDifficulty.id,
        startWord: pair.startWord,
        targetWord: pair.targetWord,
      });
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('game', game.id);
      window.history.replaceState({}, '', nextUrl);
      setActiveGame(game);
      setMoveInput('');
      setMoveError('');
      setMoveSuccess('');
      playClickSound(soundEnabled);
      setScreen('game');
    } catch (err) {
      setCustomFeedback({
        type: 'error',
        field: 'pair',
        text: err instanceof Error ? err.message : 'Não foi possível iniciar a partida.',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      persistSoundEnabled(next);
      if (next) playClickSound(true);
      return next;
    });
  };

  const handleCloseTutorial = (dontShowAgain: boolean) => {
    setIsTutorialOpen(false);
    try {
      if (dontShowAgain) {
        window.localStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
      }
    } catch {
      // Ignora erro de storage
    }
  };

  const handleSelectDifficulty = (diff: DifficultyConfig) => {
    playClickSound(soundEnabled);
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
        playErrorSound(soundEnabled);
        setValidationFeedback({ type: 'error', text: res.message });
        return;
      }

      playSuccessSound(soundEnabled);
      setValidatedStartWord(res.canonical);
      setEligibleCount(res.eligibleCount ?? null);
      setValidationFeedback({
        type: 'success',
        text: `${res.message} (${res.eligibleCount ?? 0} destinos compatíveis encontrados)`,
      });
    } catch (err) {
      playErrorSound(soundEnabled);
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
      playClickSound(soundEnabled);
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
      setMoveSuccess('');
      playClickSound(soundEnabled);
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
    setMoveSuccess('');

    try {
      const res = await submitMoveApi(activeGame.id, moveInput);
      if (!res.accepted) {
        // Mantém o texto digitado em caso de erro para facilitar correção
        playErrorSound(soundEnabled);
        setMoveError(res.error?.message ?? 'Jogada inválida.');
        setActiveGame(res.game);
        return;
      }
      setMoveInput('');
      if (res.game.status === 'won') {
        playVictorySound(soundEnabled);
      } else {
        playSuccessSound(soundEnabled);
        setMoveSuccess('Jogada aceita! Continue avançando na escada.');
      }
      syncGameScreen(res.game);
    } catch (err) {
      playErrorSound(soundEnabled);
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
    <div className="relative min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0b0f19] dark:text-slate-100">
      <ConfettiBurst active={screen === 'victory'} />
      {/* Brilho ambiente sutil compartilhado com Quem Sou? */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl dark:bg-cyan-500/15" />
        <div className="absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b0f19]/85">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="flex items-center gap-2.5 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <img src="/logo.svg" alt="" className="h-9 w-9 shrink-0 drop-shadow-md" />
            <div>
              <span className="block text-base font-extrabold tracking-tight sm:text-lg">
                Chegar na Palavra
              </span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Escada de palavras em português
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {playerProfile && (
              <button
                type="button"
                onClick={() => setProfileModalMode('edit')}
                aria-label={`Editar perfil de ${playerProfile.nickname}`}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white pl-1.5 pr-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <PlayerAvatar avatarId={playerProfile.avatarId} size="sm" />
                <span className="max-w-24 truncate sm:max-w-32">{playerProfile.nickname}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsTutorialOpen(true)}
              aria-label="Abrir tutorial"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Tutorial</span>
            </button>
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'Desativar efeitos sonoros' : 'Ativar efeitos sonoros'}
              aria-pressed={soundEnabled}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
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
          <section aria-labelledby="home-title" className="relative space-y-6 animate-fade-in">
            <div className="glass-panel relative overflow-hidden rounded-3xl p-6 shadow-xl">
              <div className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full bg-cyan-500/15 blur-2xl" />
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-extrabold text-cyan-700 dark:text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Escada de Palavras
                  </div>
                  <h1 id="home-title" className="text-2xl font-black tracking-tight sm:text-3xl">
                    Transforme uma palavra na outra, uma letra por vez.
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                    Escolha a dificuldade, digite sua palavra inicial e sorteie um destino alcançável.
                    Cada passo deve formar uma palavra real em português.
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-center gap-2 self-center rounded-2xl border border-slate-200/70 bg-slate-50/80 p-4 dark:border-slate-700/60 dark:bg-slate-900/60">
                  <img
                    src="/logo.svg"
                    alt="Logo Chegar na Palavra"
                    className="mb-1 h-14 w-14 drop-shadow-lg animate-pulse-subtle"
                  />
                  <WordTiles word="SINO" variant="start" size="sm" />
                  <span className="text-[11px] font-bold text-slate-400">↓ 1 letra por passo</span>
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

            {roomNotice && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm"
              >
                {roomNotice}
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRoomNotice('');
                    setScreen('room_create');
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Criar sala
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoomNotice('');
                    setScreen('room_join');
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <DoorOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Entrar com código
                </button>
              </div>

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

        {/* TELAS MULTIPLAYER (FASE 13) */}
        {screen === 'room_create' && (
          <CreateRoomView
            onBack={() => setScreen('home')}
            onCreated={enterRoomLobby}
          />
        )}

        {screen === 'room_join' && (
          <JoinRoomView
            initialCode={pendingInviteCode ?? ''}
            onBack={() => setScreen('home')}
            onJoined={enterRoomLobby}
          />
        )}

        {screen === 'room_lobby' && activeRoom && playerProfile && (
          <RoomLobbyView
            room={activeRoom}
            currentPlayerId={playerProfile.id}
            sseConnected={sseConnected}
            onRoomUpdated={setActiveRoom}
            onStartGame={async () => {
              const duel = await startDuelApi(activeRoom.code);
              setActiveDuel(duel);
              setScreen('duel_game');
            }}
            onLeftRoom={leaveRoomLobbyToHome}
          />
        )}

        {screen === 'duel_game' && activeDuel && playerProfile && (
          <DuelGameView
            duel={activeDuel}
            currentPlayerId={playerProfile.id}
            sseConnected={sseConnected}
            onDuelUpdated={setActiveDuel}
            onRematch={async () => {
              const nextDuel = await startDuelApi(activeDuel.roomCode);
              setActiveDuel(nextDuel);
            }}
            onBackToLobby={async () => {
              try {
                const refreshed = await getRoomApi(activeDuel.roomCode);
                setActiveRoom(refreshed);
                setActiveDuel(null);
                setScreen('room_lobby');
              } catch {
                leaveRoomLobbyToHome();
              }
            }}
            onPlaySuccess={() => playSuccessSound(soundEnabled)}
            onPlayError={() => playErrorSound(soundEnabled)}
          />
        )}

        {screen === 'multiplayer_game' && activeMultiplayerGame && playerProfile && (
          <MultiplayerGameView
            game={activeMultiplayerGame}
            currentPlayerId={playerProfile.id}
            sseConnected={sseConnected}
            soundEnabled={soundEnabled}
            onGameUpdated={setActiveMultiplayerGame}
            onNextRound={async () => {
              const nextRound = await startNextRoundApi(activeMultiplayerGame.roomCode);
              setActiveMultiplayerGame(nextRound);
            }}
            onNewSeries={async (format) => {
              const nextGame = await startNewSeriesApi(activeMultiplayerGame.roomCode, format);
              setActiveMultiplayerGame(nextGame);
            }}
            onBackToLobby={async () => {
              try {
                const refreshed = await getRoomApi(activeMultiplayerGame.roomCode);
                setActiveRoom(refreshed);
                setActiveMultiplayerGame(null);
                setScreen('room_lobby');
              } catch {
                leaveRoomLobbyToHome();
              }
            }}
            onPlaySuccess={() => playSuccessSound(soundEnabled)}
            onPlayError={() => playErrorSound(soundEnabled)}
          />
        )}

        {/* TELA 2: PREPARAÇÃO DO DESAFIO */}
        {screen === 'prepare' && (
          <section aria-labelledby="prepare-title" className="space-y-5 animate-fade-in">
            <div className="glass-panel rounded-3xl p-5 shadow-xl sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 id="prepare-title" className="text-xl font-extrabold sm:text-2xl">
                  Preparação do desafio
                </h1>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {selectedDifficulty.label} • {selectedDifficulty.wordLength} letras • máx.{' '}
                  {selectedDifficulty.maxJumps} saltos
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                <button
                  type="button"
                  aria-pressed={challengeMode === 'auto'}
                  onClick={() => setChallengeMode('auto')}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition-all sm:text-sm ${
                    challengeMode === 'auto'
                      ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Desafio sorteado
                </button>
                <button
                  type="button"
                  aria-pressed={challengeMode === 'custom'}
                  onClick={() => setChallengeMode('custom')}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition-all sm:text-sm ${
                    challengeMode === 'custom'
                      ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Escolher minhas palavras
                </button>
              </div>

              {challengeMode === 'auto' ? (
                <>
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
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-emerald-400 dark:focus:bg-slate-900"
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
                </>
              ) : (
                <>
                  <form onSubmit={handleValidateCustomChallenge} className="mt-5 space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="custom-start-input" className="block text-sm font-semibold">
                          Palavra inicial
                        </label>
                        <input
                          id="custom-start-input"
                          type="text"
                          value={customStartInput}
                          onChange={(e) => {
                            setCustomStartInput(e.target.value.toUpperCase());
                            setCustomFeedback({ type: 'idle', text: '' });
                          }}
                          placeholder={`Ex.: ${selectedDifficulty.wordLength === 4 ? 'LADO' : 'CARRO'}`}
                          className={`mt-1.5 w-full rounded-xl border bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:bg-white focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-emerald-400 dark:focus:bg-slate-900 ${
                            customFeedback.type === 'error' &&
                            (customFeedback.field === 'startWord' || customFeedback.field === 'pair')
                              ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                              : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20 dark:border-slate-700'
                          }`}
                        />
                      </div>

                      <div>
                        <label htmlFor="custom-target-input" className="block text-sm font-semibold">
                          Palavra-alvo
                        </label>
                        <input
                          id="custom-target-input"
                          type="text"
                          value={customTargetInput}
                          onChange={(e) => {
                            setCustomTargetInput(e.target.value.toUpperCase());
                            setCustomFeedback({ type: 'idle', text: '' });
                          }}
                          placeholder={`Ex.: ${selectedDifficulty.wordLength === 4 ? 'FIGO' : 'BARCO'}`}
                          className={`mt-1.5 w-full rounded-xl border bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:bg-white focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-emerald-400 dark:focus:bg-slate-900 ${
                            customFeedback.type === 'error' &&
                            (customFeedback.field === 'targetWord' || customFeedback.field === 'pair')
                              ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                              : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20 dark:border-slate-700'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        As duas palavras devem ter {selectedDifficulty.wordLength} letras e possuir caminho válido em até {selectedDifficulty.maxJumps} saltos.
                      </span>
                      <button
                        type="submit"
                        disabled={isValidatingCustom}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 sm:text-sm"
                      >
                        {isValidatingCustom && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Validar desafio
                      </button>
                    </div>

                    {customFeedback.type !== 'idle' && (
                      <p
                        role="alert"
                        className={`text-xs font-medium sm:text-sm ${
                          customFeedback.type === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {customFeedback.text}
                      </p>
                    )}

                    {customFeedback.validatedPair && (
                      <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4 dark:border-emerald-800 dark:bg-emerald-950/20">
                        <WordTiles word={customFeedback.validatedPair.startWord} variant="start" size="sm" />
                        <ArrowRight className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        <WordTiles word={customFeedback.validatedPair.targetWord} variant="target" size="sm" />
                      </div>
                    )}
                  </form>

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
                      onClick={handleStartCustomGame}
                      disabled={isStarting || isValidatingCustom || !customStartInput.trim() || !customTargetInput.trim()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isStarting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      Iniciar desafio personalizado
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* TELA 3: PARTIDA REAL */}
        {screen === 'game' && activeGame && (
          <section aria-labelledby="game-title" className="space-y-5 animate-fade-in">
            <div className="glass-panel rounded-3xl p-5 shadow-xl sm:p-6">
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

              {/* Barra de progresso de saltos */}
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((activeGame.jumpsUsed / Math.max(1, activeGame.maxJumps)) * 100))}%`,
                  }}
                />
              </div>

              {/* Escada */}
              <div className="my-6 space-y-2.5">
                {activeGame.ladder.map((word, idx) => {
                  const isStart = idx === 0;
                  const isCurrent = idx === activeGame.ladder.length - 1;
                  return (
                    <div key={`${word}-${idx}`} className="flex items-center justify-between gap-2 sm:gap-3">
                      <span
                        className={`w-14 shrink-0 text-left font-mono text-[11px] font-bold ${
                          isCurrent && !isStart
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {isStart ? 'Início' : isCurrent ? `#${idx} Atual` : `#${idx}`}
                      </span>
                      <WordTiles
                        word={word}
                        previousWord={idx > 0 ? activeGame.ladder[idx - 1] : undefined}
                        variant={isStart ? 'start' : isCurrent ? 'current' : 'step'}
                        size="md"
                      />
                      <span className="hidden w-14 sm:inline-block" />
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-2 pt-1 opacity-75 sm:gap-3">
                  <span className="w-14 shrink-0 text-left font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    Alvo
                  </span>
                  <WordTiles word={activeGame.targetWord} variant="target" size="sm" />
                  <span className="hidden w-14 sm:inline-block" />
                </div>
              </div>

              {/* Entrada da próxima palavra */}
              <form onSubmit={handleSubmitMove} className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <label htmlFor="move-input" className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Próxima palavra ({activeGame.wordLength} letras)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="move-input"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    value={moveInput}
                    onChange={(e) => {
                      setMoveInput(e.target.value.toUpperCase());
                      setMoveError('');
                      setMoveSuccess('');
                    }}
                    placeholder="Digite trocando 1 letra"
                    className={`w-full rounded-xl border bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:bg-white focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-emerald-400 dark:focus:bg-slate-900 ${
                      moveError
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20 dark:border-slate-700'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingMove}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
                  <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 sm:text-sm">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{moveError}</span>
                  </p>
                )}

                {!moveError && moveSuccess && (
                  <p role="status" className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 sm:text-sm">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{moveSuccess}</span>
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
          <section aria-labelledby="victory-title" className="space-y-5 animate-fade-in">
            <div className="glass-panel rounded-3xl border-emerald-300/60 p-6 text-center shadow-2xl dark:border-emerald-500/40">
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

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleNewChallenge}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Novo desafio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNewChallenge();
                    setScreen('home');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Trocar dificuldade
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TELA 5: DERROTA */}
        {screen === 'defeat' && activeGame && (
          <section aria-labelledby="defeat-title" className="space-y-5 animate-fade-in">
            <div className="glass-panel rounded-3xl border-rose-300/60 p-6 text-center shadow-2xl dark:border-rose-500/40">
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

      <TutorialModal isOpen={isTutorialOpen} onClose={handleCloseTutorial} />

      <PlayerProfileModal
        isOpen={profileModalMode !== null}
        mode={profileModalMode ?? 'create'}
        initialPlayer={playerProfile}
        onSuccess={(savedPlayer) => {
          const wasCreating = profileModalMode === 'create';
          setPlayerProfile(savedPlayer);
          setProfileModalMode(null);
          playSuccessSound(soundEnabled);
          if (wasCreating) {
            try {
              if (window.localStorage.getItem(TUTORIAL_STORAGE_KEY) !== 'true') {
                setIsTutorialOpen(true);
              }
            } catch {
              // Ignora erro de storage
            }
          }
        }}
        onClose={
          profileModalMode === 'edit' ? () => setProfileModalMode(null) : undefined
        }
      />
    </div>
  );
}

export default App;
