import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Loader2,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';
import { WordTiles } from './WordTiles';
import { PlayerAvatar } from './PlayerAvatar';
import {
  submitMultiplayerMoveApi,
  type PublicMultiplayerGame,
} from '../services/multiplayerApi';

interface MultiplayerGameViewProps {
  game: PublicMultiplayerGame;
  currentPlayerId: string;
  sseConnected: boolean;
  soundEnabled: boolean;
  onGameUpdated: (game: PublicMultiplayerGame) => void;
  onBackToLobby: () => void;
  onPlaySuccess: () => void;
  onPlayError: () => void;
}

export const MultiplayerGameView: React.FC<MultiplayerGameViewProps> = ({
  game,
  currentPlayerId,
  sseConnected,
  onGameUpdated,
  onBackToLobby,
  onPlaySuccess,
  onPlayError,
}) => {
  const [wordInput, setWordInput] = useState('');
  const [moveError, setMoveError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isFinished = game.status === 'finished';
  const isPaused = game.status === 'paused';
  const isMyTurn = game.status === 'active' && game.currentTurnPlayerId === currentPlayerId;
  const currentTurnPlayer = game.participants.find((p) => p.playerId === game.currentTurnPlayerId);
  const winner = game.winnerPlayerId
    ? game.participants.find((p) => p.playerId === game.winnerPlayerId)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMyTurn || isSubmitting) return;

    setMoveError('');
    setIsSubmitting(true);
    try {
      const res = await submitMultiplayerMoveApi({
        gameId: game.id,
        word: wordInput,
        turnVersion: game.turnVersion,
      });
      setWordInput('');
      onPlaySuccess();
      onGameUpdated(res.game);
    } catch (err) {
      onPlayError();
      setMoveError(err instanceof Error ? err.message : 'Jogada inválida.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section aria-labelledby="mp-game-title" className="space-y-5">
      {/* Resultado final */}
      {isFinished && (
        <div
          className={`rounded-2xl border p-6 text-center shadow-sm animate-fade-in ${
            game.result === 'won'
              ? 'border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-slate-900'
              : 'border-rose-200 bg-white dark:border-rose-900/60 dark:bg-slate-900'
          }`}
        >
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
              game.result === 'won'
                ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                : 'bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400'
            }`}
          >
            {game.result === 'won' ? (
              <Trophy className="h-7 w-7" aria-hidden="true" />
            ) : (
              <XCircle className="h-7 w-7" aria-hidden="true" />
            )}
          </div>

          <h2 className="mt-3 text-xl font-extrabold sm:text-2xl">
            {game.result === 'won' && winner
              ? winner.playerId === currentPlayerId
                ? 'Você venceu a partida!'
                : `${winner.nickname} venceu a partida!`
              : 'Limite de saltos atingido — sem vencedor'}
          </h2>

          {winner && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <PlayerAvatar avatarId={winner.avatarId} size="sm" />
              <span>{winner.nickname}</span>
            </div>
          )}

          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            {game.startWord} → {game.targetWord} • <strong>{game.totalMoves} saltos</strong>
            {game.optimalDistance !== null && ` (ótimo: ${game.optimalDistance})`}
            {game.durationMs !== null && ` • ${Math.max(1, Math.round(game.durationMs / 1000))}s`}
          </p>

          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar ao lobby
            </button>
          </div>
        </div>
      )}

      {/* Card principal da partida */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Alvo da sala {game.roomCode}
            </span>
            <div className="mt-1">
              <WordTiles word={game.targetWord} variant="target" size="sm" />
            </div>
          </div>

          <div className="text-right">
            <span
              id="mp-game-title"
              className="block text-xs font-bold uppercase tracking-wider text-slate-400"
            >
              Saltos ({sseConnected ? 'ao vivo' : 'reconectando'})
            </span>
            <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {game.totalMoves}{' '}
              <span className="text-sm font-semibold text-slate-400">/ {game.maxJumps}</span>
            </span>
          </div>
        </div>

        {/* Barra de progresso */}
        <div
          className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.round((game.totalMoves / Math.max(1, game.maxJumps)) * 100))}%`,
            }}
          />
        </div>

        {/* Banner de turno */}
        {!isFinished && (
          <div
            role="status"
            className={`mt-4 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold sm:text-sm ${
              isPaused
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                : isMyTurn
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {currentTurnPlayer && (
                <PlayerAvatar avatarId={currentTurnPlayer.avatarId} size="sm" />
              )}
              <span>
                {isPaused
                  ? 'Partida pausada aguardando reconexão...'
                  : isMyTurn
                    ? 'Sua vez! Envie a próxima palavra.'
                    : `Vez de ${currentTurnPlayer?.nickname ?? 'outro jogador'}`}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] opacity-75">
              <Clock className="h-3 w-3" aria-hidden="true" />
              T{game.turnVersion}
            </span>
          </div>
        )}

        {/* Participantes */}
        <div className="mt-4 flex flex-wrap gap-2">
          {game.participants.map((p) => {
            const isTurn = !isFinished && p.playerId === game.currentTurnPlayerId;
            return (
              <div
                key={p.playerId}
                className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                  isTurn
                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                }`}
              >
                <PlayerAvatar avatarId={p.avatarId} size="sm" />
                <span>{p.nickname}</span>
                <span className="font-mono text-[10px] opacity-75">({p.movesCount})</span>
                {p.status !== 'connected' && (
                  <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    off
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Escada */}
        <div className="my-6 space-y-2.5">
          {game.ladder.map((word, idx) => {
            const isStart = idx === 0;
            const isCurrent = idx === game.ladder.length - 1;
            const moveAuthor = idx > 0 ? game.moves[idx - 1] : null;
            return (
              <div key={`${word}-${idx}`} className="flex items-center justify-between gap-2 sm:gap-3">
                <span className="w-16 shrink-0 text-left font-mono text-[11px] font-bold text-slate-400">
                  {isStart ? 'Início' : `#${idx}`}
                </span>
                <WordTiles
                  word={word}
                  previousWord={idx > 0 ? game.ladder[idx - 1] : undefined}
                  variant={isStart ? 'start' : isCurrent ? 'current' : 'step'}
                  size="md"
                />
                <span className="w-20 shrink-0 truncate text-right text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {moveAuthor ? moveAuthor.nickname : ''}
                </span>
              </div>
            );
          })}
        </div>

        {/* Formulário de jogada */}
        {!isFinished && (
          <form
            onSubmit={handleSubmit}
            className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800"
          >
            <label
              htmlFor="mp-move-input"
              className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              {isMyTurn
                ? `Sua jogada (${game.startWord.length} letras)`
                : `Aguarde ${currentTurnPlayer?.nickname ?? 'o jogador da vez'}`}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="mp-move-input"
                type="text"
                disabled={!isMyTurn || isSubmitting}
                value={wordInput}
                onChange={(e) => {
                  setWordInput(e.target.value.toUpperCase());
                  setMoveError('');
                }}
                placeholder={isMyTurn ? 'Digite trocando 1 letra' : 'Aguardando seu turno...'}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-lg font-bold uppercase tracking-widest text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
              <button
                type="submit"
                disabled={!isMyTurn || isSubmitting}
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
    </section>
  );
};
