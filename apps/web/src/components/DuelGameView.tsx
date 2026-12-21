import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DUEL_TARGET_MODES } from '@chegar/game-engine';
import { WordTiles } from './WordTiles';
import { PlayerAvatar } from './PlayerAvatar';
import { ConfettiBurst } from './ConfettiBurst';
import {
  DuelMoveError,
  submitDuelMoveApi,
  type PublicDuelMatch,
} from '../services/duelApi';

interface DuelGameViewProps {
  duel: PublicDuelMatch;
  currentPlayerId: string;
  sseConnected: boolean;
  onDuelUpdated: (duel: PublicDuelMatch) => void;
  onRematch: () => Promise<void>;
  onBackToLobby: () => void;
  onPlaySuccess: () => void;
  onPlayError: () => void;
}

export const DuelGameView: React.FC<DuelGameViewProps> = ({
  duel,
  currentPlayerId,
  sseConnected,
  onDuelUpdated,
  onRematch,
  onBackToLobby,
  onPlaySuccess,
  onPlayError,
}) => {
  const [wordInput, setWordInput] = useState('');
  const [moveError, setMoveError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStartingRematch, setIsStartingRematch] = useState(false);
  const [rematchError, setRematchError] = useState('');

  const round = duel.currentRound;
  const isDuelFinished = duel.status === 'finished';
  const isRoundFinished = round?.status === 'finished';
  const isPlayingRound =
    !isDuelFinished &&
    round?.status === 'active' &&
    round.myState.status === 'playing';

  const isHost = duel.scores.some((s) => s.playerId === currentPlayerId && s.role === 'host');
  const winner = duel.winnerPlayerId
    ? duel.scores.find((s) => s.playerId === duel.winnerPlayerId) ?? null
    : null;
  const modeMeta = DUEL_TARGET_MODES[duel.mode] ?? DUEL_TARGET_MODES.classic;

  // Sincronia do cronômetro com o servidor
  const serverOffsetMs = useMemo(() => {
    if (!round) return 0;
    return new Date(round.serverNow).getTime() - Date.now();
  }, [round?.id, round?.serverNow]);

  const [secondsLeft, setSecondsLeft] = useState<number>(round?.remainingSeconds ?? 0);

  useEffect(() => {
    if (!round || round.status !== 'active') {
      setSecondsLeft(0);
      return;
    }
    const endsAtMs = new Date(round.endsAt).getTime();
    const tick = () => {
      const serverNowApprox = Date.now() + serverOffsetMs;
      const rem = Math.max(0, Math.ceil((endsAtMs - serverNowApprox) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [round?.id, round?.status, round?.endsAt, serverOffsetMs]);

  // Limpa input e erros ao iniciar novo desafio automaticamente
  useEffect(() => {
    setWordInput('');
    setMoveError('');
  }, [round?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPlayingRound || isSubmitting || !wordInput.trim()) return;

    setMoveError('');
    setIsSubmitting(true);
    try {
      const res = await submitDuelMoveApi(duel.id, wordInput);
      setWordInput('');
      onPlaySuccess();
      onDuelUpdated(res.duel);
    } catch (err) {
      onPlayError();
      if (err instanceof DuelMoveError && err.duel) {
        onDuelUpdated(err.duel);
      }
      setMoveError(err instanceof Error ? err.message : 'Jogada inválida.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRematchClick = async () => {
    setRematchError('');
    setIsStartingRematch(true);
    try {
      await onRematch();
    } catch (err) {
      setRematchError(
        err instanceof Error ? err.message : 'Não foi possível iniciar revanche.'
      );
    } finally {
      setIsStartingRematch(false);
    }
  };

  return (
    <section aria-labelledby="duel-title" className="space-y-5 animate-fade-in">
      <ConfettiBurst active={isDuelFinished} />

      {/* Área Superior: Placar e Progresso até a Meta */}
      <div className="glass-panel rounded-2xl p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5 dark:border-slate-700/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-indigo-500/15 px-2.5 py-0.5 text-xs font-black text-indigo-700 ring-1 ring-indigo-500/30 dark:text-indigo-300">
              Desafio #{duel.currentRoundNumber}
            </span>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {modeMeta.label} • Meta: {duel.targetScore.toLocaleString('pt-BR')} pts
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
              sseConnected
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {sseConnected ? 'Ao vivo' : 'Reconectando...'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {duel.scores.map((sc) => {
            const isMe = sc.playerId === currentPlayerId;
            return (
              <div
                key={sc.playerId}
                className={`rounded-xl border p-3 transition-all ${
                  sc.isLeader
                    ? 'border-amber-400/60 bg-amber-500/10 dark:bg-amber-500/15'
                    : isMe
                      ? 'border-cyan-400/50 bg-cyan-500/10 dark:bg-cyan-500/15'
                      : 'border-slate-200/80 bg-white/70 dark:border-slate-700/60 dark:bg-slate-900/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <PlayerAvatar avatarId={sc.avatarId} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold sm:text-sm">
                          {sc.nickname}
                        </span>
                        {isMe && (
                          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Você
                          </span>
                        )}
                        {sc.isLeader && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-700 dark:text-amber-300">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Líder
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {sc.roundsCompleted} {sc.roundsCompleted === 1 ? 'desafio' : 'desafios'} •{' '}
                        {sc.connectionStatus === 'connected' ? 'online' : 'desconectado'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-lg font-black text-emerald-600 dark:text-emerald-400">
                      {sc.totalScore.toLocaleString('pt-BR')}
                    </span>
                    <span className="block text-[10px] font-semibold text-slate-400">
                      {sc.progressPercent}%
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      sc.isLeader ? 'bg-amber-500' : 'bg-cyan-500'
                    }`}
                    style={{ width: `${sc.progressPercent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tela Final de Vitória do Duelo */}
      {isDuelFinished && (
        <div className="glass-panel relative overflow-hidden rounded-3xl border-amber-400/60 p-6 text-center shadow-2xl animate-fade-in">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-300">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>

          <h2 className="mt-3 text-xl font-extrabold sm:text-2xl">
            {winner
              ? winner.playerId === currentPlayerId
                ? 'Você venceu o duelo!'
                : `${winner.nickname} venceu o duelo!`
              : 'Duelo encerrado!'}
          </h2>

          {winner && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-amber-500/15 px-3.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
              <PlayerAvatar avatarId={winner.avatarId} size="sm" />
              <span>
                {winner.nickname} • {winner.totalScore.toLocaleString('pt-BR')} pts
              </span>
            </div>
          )}

          {/* Estatísticas finais e histórico */}
          {duel.roundHistory.length > 0 && (
            <div className="mx-auto mt-5 max-w-lg space-y-2 rounded-2xl border border-slate-200/80 bg-white/60 p-4 text-left dark:border-slate-700/60 dark:bg-slate-900/50">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Histórico dos desafios ({duel.roundHistory.length})
              </h3>
              <ul className="space-y-1.5 text-xs">
                {duel.roundHistory.map((h) => (
                  <li
                    key={h.roundId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-100/70 px-2.5 py-1.5 dark:bg-slate-800/60"
                  >
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                      #{h.roundNumber}: {h.startWord} → {h.targetWord}
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {h.results.map((r) => `${r.nickname}: +${r.earnedPoints}`).join(' • ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {rematchError && (
            <p role="alert" className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
              {rematchError}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {isHost ? (
              <button
                type="button"
                disabled={isStartingRematch}
                onClick={() => void handleRematchClick()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {isStartingRematch ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                Revanche
              </button>
            ) : (
              <span className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Aguardando o anfitrião iniciar revanche...
              </span>
            )}
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar ao lobby
            </button>
          </div>
        </div>
      )}

      {/* Resultado intermediário do desafio (transição automática para o próximo) */}
      {!isDuelFinished && round && isRoundFinished && (
        <div className="glass-panel rounded-3xl border-cyan-400/50 p-5 shadow-xl animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold sm:text-lg">
              Resultado do Desafio #{round.roundNumber}: {round.startWord} → {round.targetWord}
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-700 dark:text-cyan-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Próximo desafio em instantes...
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                nickname:
                  duel.scores.find((s) => s.playerId === currentPlayerId)?.nickname ?? 'Você',
                status: round.myState.status,
                earnedPoints: round.myState.earnedPoints,
                invalidAttempts: round.myState.invalidAttempts,
                solveTimeMs: round.myState.solveTimeMs,
                ladder: round.myState.ladder,
              },
              ...round.opponents.map((op) => ({
                nickname: op.nickname,
                status: op.status,
                earnedPoints: op.earnedPoints,
                invalidAttempts: op.invalidAttempts,
                solveTimeMs: op.solveTimeMs,
                ladder: op.ladder ?? [],
              })),
            ].map((res, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/80 bg-white/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{res.nickname}</span>
                  <span
                    className={`font-mono text-sm font-black ${
                      res.earnedPoints > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    +{res.earnedPoints} pts
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {res.status === 'solved' && res.solveTimeMs !== null
                    ? `Resolvido em ${(res.solveTimeMs / 1000).toFixed(1)}s`
                    : 'Não resolveu a tempo'}{' '}
                  • {res.invalidAttempts}{' '}
                  {res.invalidAttempts === 1 ? 'erro' : 'erros'}
                </p>
                {res.ladder.length > 0 && (
                  <p className="mt-1.5 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {res.ladder.join(' → ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Área Central do Duelo Ativo */}
      {round && !isDuelFinished && (
        <div className="glass-panel rounded-3xl p-5 shadow-xl sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <span
                id="duel-title"
                className="text-xs font-bold uppercase tracking-wider text-slate-400"
              >
                Alvo do Desafio #{round.roundNumber}
              </span>
              <div className="mt-1">
                <WordTiles word={round.targetWord} variant="target" size="sm" />
              </div>
            </div>

            <div className="text-right">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                Tempo restante
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-2xl font-black ${
                  secondsLeft <= 5
                    ? 'text-rose-500'
                    : secondsLeft <= 15
                      ? 'text-amber-500'
                      : 'text-cyan-600 dark:text-cyan-400'
                }`}
              >
                <Clock className="h-5 w-5" aria-hidden="true" />
                {secondsLeft}s
              </span>
            </div>
          </div>

          {/* Status do adversário (sem revelar caminho) */}
          <div className="mt-4 flex flex-wrap gap-2">
            {round.opponents.map((op) => (
              <div
                key={op.playerId}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-bold dark:border-slate-700/60 dark:bg-slate-800/70"
              >
                <PlayerAvatar avatarId={op.avatarId} size="sm" />
                <span>{op.nickname}:</span>
                {op.status === 'solved' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Concluiu (+{op.earnedPoints} pts)
                  </span>
                ) : op.status === 'failed' ? (
                  <span className="inline-flex items-center gap-1 text-rose-500">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Tempo esgotado
                  </span>
                ) : (
                  <span className="text-cyan-600 dark:text-cyan-400">Jogando...</span>
                )}
              </div>
            ))}
          </div>

          {/* Feedback quando você já resolveu este desafio */}
          {round.myState.status === 'solved' && round.status === 'active' && (
            <div
              role="status"
              className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/60 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-200"
            >
              <span>
                Desafio concluído! Você ganhou <strong>+{round.myState.earnedPoints} pontos</strong>.
              </span>
              <span className="text-xs opacity-80">Aguardando adversário...</span>
            </div>
          )}

          {/* Escada Individual do Jogador */}
          <div className="my-6 space-y-2.5">
            {round.myState.ladder.map((word, idx) => {
              const isStart = idx === 0;
              const isCurrent = idx === round.myState.ladder.length - 1;
              return (
                <div
                  key={`${word}-${idx}`}
                  className="flex items-center justify-between gap-2 sm:gap-3"
                >
                  <span className="w-16 shrink-0 text-left font-mono text-[11px] font-bold text-slate-400">
                    {isStart ? 'Início' : `#${idx}`}
                  </span>
                  <WordTiles
                    word={word}
                    previousWord={idx > 0 ? round.myState.ladder[idx - 1] : undefined}
                    variant={isStart ? 'start' : isCurrent ? 'current' : 'step'}
                    size="md"
                  />
                  <span className="w-20 shrink-0 text-right font-mono text-[11px] font-semibold text-slate-400">
                    {isStart ? '' : 'ok'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Entrada de jogada individual */}
          {isPlayingRound && (
            <form
              onSubmit={handleSubmit}
              className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <label htmlFor="duel-move-input">
                  Sua jogada ({round.startWord.length} letras)
                </label>
                <span>
                  Tentativa #{round.myState.attemptNumber} • Erros:{' '}
                  {round.myState.invalidAttempts}
                </span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="duel-move-input"
                  type="text"
                  disabled={isSubmitting}
                  value={wordInput}
                  onChange={(e) => {
                    setWordInput(e.target.value.toUpperCase());
                    setMoveError('');
                  }}
                  placeholder="Digite trocando 1 letra"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  Enviar
                </button>
              </div>

              {moveError && (
                <p
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 sm:text-sm"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{moveError}</span>
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </section>
  );
};
