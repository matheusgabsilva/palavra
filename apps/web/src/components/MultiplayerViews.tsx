import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  DoorOpen,
  Globe,
  Loader2,
  Lock,
  Play,
  Share2,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { DIFFICULTIES, DIFFICULTY_LIST, type DifficultyId } from '@chegar/game-engine';
import { PlayerAvatar } from './PlayerAvatar';
import { RoomQrCode } from './RoomQrCode';
import {
  buildRoomInviteUrl,
  createRoomApi,
  joinRoomApi,
  leaveRoomApi,
  SERIES_FORMAT_META,
  updateRoomApi,
  type PublicRoom,
  type RoomVisibility,
  type SeriesFormat,
} from '../services/roomApi';

const SERIES_FORMATS: SeriesFormat[] = ['best_of_3', 'best_of_5', 'best_of_7'];

export const CreateRoomView: React.FC<{
  onBack: () => void;
  onCreated: (room: PublicRoom) => void;
}> = ({ onBack, onCreated }) => {
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [difficulty, setDifficulty] = useState<DifficultyId>('facil');
  const [seriesFormat, setSeriesFormat] = useState<SeriesFormat>('best_of_3');
  const [maxPlayers, setMaxPlayers] = useState<number>(4);
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsCreating(true);
    try {
      const room = await createRoomApi({ visibility, difficulty, seriesFormat, maxPlayers });
      onCreated(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar sala.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <section aria-labelledby="create-room-title" className="space-y-5 animate-fade-in">
      <div className="glass-panel relative overflow-hidden rounded-3xl p-5 shadow-xl sm:p-6">
        <div className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full bg-cyan-500/15 blur-2xl" />
        <h1 id="create-room-title" className="text-xl font-black sm:text-2xl">
          Criar sala multiplayer
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
          Configure a sala e compartilhe o código ou QR Code com os participantes.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <span className="block text-sm font-semibold">Visibilidade</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={visibility === 'private'}
                onClick={() => setVisibility('private')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-bold sm:text-sm ${
                  visibility === 'private'
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Privada
              </button>
              <button
                type="button"
                aria-pressed={visibility === 'public'}
                onClick={() => setVisibility('public')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-bold sm:text-sm ${
                  visibility === 'public'
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
                Pública
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="room-difficulty-select" className="block text-sm font-semibold">
                Dificuldade
              </label>
              <select
                id="room-difficulty-select"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyId)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {DIFFICULTY_LIST.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label} ({d.wordLength} letras)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="room-maxplayers-select" className="block text-sm font-semibold">
                Máximo de participantes
              </label>
              <select
                id="room-maxplayers-select"
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} jogadores
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-sm font-semibold">Formato da série</span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {SERIES_FORMATS.map((fmt) => {
                const meta = SERIES_FORMAT_META[fmt];
                const selected = seriesFormat === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSeriesFormat(fmt)}
                    className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                      selected
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-800 ring-1 ring-cyan-500/30 dark:text-cyan-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    <span className="text-xs font-black sm:text-sm">{meta.label}</span>
                    <span className="mt-0.5 text-[10px] font-semibold opacity-80">
                      {meta.targetWins} vitórias
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isCreating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Criar sala
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};

export const JoinRoomView: React.FC<{
  initialCode?: string;
  onBack: () => void;
  onJoined: (room: PublicRoom) => void;
}> = ({ initialCode = '', onBack, onJoined }) => {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [error, setError] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsJoining(true);
    try {
      const room = await joinRoomApi(code);
      onJoined(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar na sala.');
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <section aria-labelledby="join-room-title" className="space-y-5 animate-fade-in">
      <div className="glass-panel relative overflow-hidden rounded-3xl p-5 shadow-xl sm:p-6">
        <div className="pointer-events-none absolute -top-12 -left-12 h-32 w-32 rounded-full bg-indigo-500/15 blur-2xl" />
        <h1 id="join-room-title" className="text-xl font-black sm:text-2xl">
          Entrar em uma sala
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
          Digite o código de 5 caracteres compartilhado pelo anfitrião.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="room-code-input" className="block text-sm font-semibold">
              Código da sala
            </label>
            <input
              id="room-code-input"
              type="text"
              maxLength={5}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                setError('');
              }}
              placeholder="Ex.: K7M2P"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-center font-mono text-2xl font-extrabold uppercase tracking-[0.3em] text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar
            </button>
            <button
              type="submit"
              disabled={isJoining || code.trim().length !== 5}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isJoining && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Entrar na sala
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};

export const RoomLobbyView: React.FC<{
  room: PublicRoom;
  currentPlayerId: string;
  sseConnected: boolean;
  onRoomUpdated: (room: PublicRoom) => void;
  onStartGame: () => Promise<void>;
  onLeftRoom: () => void;
}> = ({ room, currentPlayerId, sseConnected, onRoomUpdated, onStartGame, onLeftRoom }) => {
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const isHost = room.hostPlayerId === currentPlayerId;
  const diffConfig = DIFFICULTIES[room.difficulty];
  const inviteUrl = buildRoomInviteUrl(room.code);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleShareInvite = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Chegar na Palavra — Sala ${room.code}`,
          text: `Entre na minha sala (${room.code}) no Chegar na Palavra!`,
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback para copiar link
      }
    }
    await handleCopyInvite();
  };

  const handleHostUpdate = async (patch: {
    difficulty?: DifficultyId;
    seriesFormat?: SeriesFormat;
    maxPlayers?: number;
    action?: 'start_preparing' | 'cancel';
  }) => {
    setActionError('');
    setIsUpdating(true);
    try {
      const updated = await updateRoomApi(room.code, patch);
      onRoomUpdated(updated);
      if (updated.status === 'cancelled') {
        onLeftRoom();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar sala.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleLeave = async () => {
    setActionError('');
    setIsUpdating(true);
    try {
      await leaveRoomApi(room.code);
      onLeftRoom();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao sair da sala.');
    } finally {
      setIsUpdating(false);
    }
  };

  const allConnected = room.participants.every((p) => p.status === 'connected');
  const canStartMultiplayer = isHost && room.participants.length >= 2 && allConnected && !isUpdating;

  const handleStartMultiplayer = async () => {
    setActionError('');
    setIsUpdating(true);
    try {
      await onStartGame();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível iniciar a partida.');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <section aria-labelledby="lobby-title" className="space-y-5 animate-fade-in">
      <div className="glass-panel relative overflow-hidden rounded-3xl p-5 shadow-xl sm:p-6">
        {/* Cabeçalho da sala */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-slate-700/60">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-xl bg-cyan-500/15 px-3 py-1 font-mono text-sm font-black tracking-widest text-cyan-800 ring-1 ring-cyan-500/30 dark:text-cyan-300">
                {room.code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {room.visibility === 'private' ? (
                  <>
                    <Lock className="h-3 w-3" aria-hidden="true" /> Privada
                  </>
                ) : (
                  <>
                    <Globe className="h-3 w-3" aria-hidden="true" /> Pública
                  </>
                )}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-xs font-bold text-indigo-800 ring-1 ring-indigo-500/30 dark:text-indigo-200">
                <Trophy className="h-3 w-3" aria-hidden="true" />
                {SERIES_FORMAT_META[room.seriesFormat]?.label ?? 'Melhor de 3'} •{' '}
                {room.targetWins} vitórias
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                  sseConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {sseConnected ? 'Tempo real ativo' : 'Sincronizando...'}
              </span>
            </div>
            <h1 id="lobby-title" className="mt-2 text-lg font-extrabold sm:text-xl">
              Lobby da Sala • {diffConfig.label} ({diffConfig.wordLength} letras)
            </h1>
          </div>

          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {room.activePlayerCount} / {room.maxPlayers} • {room.availableSlots}{' '}
              {room.availableSlots === 1 ? 'vaga' : 'vagas'}
            </span>
          </div>
        </div>

        {/* Estado da sala */}
        {room.status === 'starting' && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 sm:text-sm"
          >
            Sala em preparação! A execução dos turnos multiplayer será habilitada na Fase 14.
          </div>
        )}

        {/* Convite + QR Code */}
        <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="space-y-2.5 min-w-0">
            <h2 className="text-sm font-bold">Convidar jogadores</h2>
            <p className="truncate rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {inviteUrl}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Link copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar link
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Compartilhar
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <RoomQrCode url={inviteUrl} code={room.code} />
          </div>
        </div>

        {/* Lista de Participantes */}
        <div className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Participantes ({room.participants.length})
          </h2>
          <ul className="mt-2.5 space-y-2">
            {room.participants.map((p) => {
              const isMe = p.playerId === currentPlayerId;
              const allConnected = room.participants.every((p) => p.status === 'connected');
  const canStartMultiplayer = isHost && room.participants.length >= 2 && allConnected && !isUpdating;

  const handleStartMultiplayer = async () => {
    setActionError('');
    setIsUpdating(true);
    try {
      await onStartGame();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível iniciar a partida.');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
                <li
                  key={p.playerId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PlayerAvatar avatarId={p.avatarId} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold">{p.nickname}</span>
                        {isMe && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Você
                          </span>
                        )}
                        {p.role === 'host' && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Anfitrião
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      p.status === 'connected'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                    }`}
                  >
                    {p.status === 'connected' ? 'Conectado' : 'Desconectado'}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Controles do Anfitrião */}
        {isHost && room.status === 'waiting' && (
          <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
            <h2 className="text-sm font-bold">Controles do anfitrião</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="lobby-difficulty-select" className="block text-xs font-semibold">
                  Alterar dificuldade
                </label>
                <select
                  id="lobby-difficulty-select"
                  value={room.difficulty}
                  disabled={isUpdating}
                  onChange={(e) =>
                    void handleHostUpdate({ difficulty: e.target.value as DifficultyId })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
                >
                  {DIFFICULTY_LIST.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.wordLength} letras)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="lobby-series-format-select" className="block text-xs font-semibold">
                  Formato da série
                </label>
                <select
                  id="lobby-series-format-select"
                  value={room.seriesFormat}
                  disabled={isUpdating}
                  onChange={(e) =>
                    void handleHostUpdate({ seriesFormat: e.target.value as SeriesFormat })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
                >
                  {SERIES_FORMATS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {SERIES_FORMAT_META[fmt].label} ({SERIES_FORMAT_META[fmt].targetWins} vitórias)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="lobby-maxplayers-select" className="block text-xs font-semibold">
                  Limite de participantes
                </label>
                <select
                  id="lobby-maxplayers-select"
                  value={room.maxPlayers}
                  disabled={isUpdating}
                  onChange={(e) =>
                    void handleHostUpdate({ maxPlayers: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
                >
                  {[2, 3, 4, 5, 6, 7, 8]
                    .filter((n) => n >= room.activePlayerCount)
                    .map((n) => (
                      <option key={n} value={n}>
                        {n} jogadores
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {actionError && (
          <p role="alert" className="mt-4 text-xs font-semibold text-rose-600 dark:text-rose-400">
            {actionError}
          </p>
        )}

        {/* Ações do rodapé */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            disabled={isUpdating}
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:text-sm"
          >
            <DoorOpen className="h-4 w-4" aria-hidden="true" />
            Sair da sala
          </button>

          {isHost && (
            <div className="flex flex-wrap gap-2">
              {room.status === 'waiting' && (
                <>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleHostUpdate({ action: 'cancel' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30 sm:text-sm"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Encerrar sala
                  </button>
                  <button
                    type="button"
                    disabled={!canStartMultiplayer}
                    onClick={() => void handleStartMultiplayer()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Iniciar partida
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
