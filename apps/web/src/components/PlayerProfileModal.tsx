import React, { useEffect, useState } from 'react';
import { Loader2, UserCheck, X } from 'lucide-react';
import { AVATAR_OPTIONS, PlayerAvatar } from './PlayerAvatar';
import {
  registerPlayerApi,
  updateMyProfileApi,
  type PlayerAvatarId,
  type PublicPlayer,
} from '../services/playerApi';

interface PlayerProfileModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialPlayer: PublicPlayer | null;
  onSuccess: (player: PublicPlayer) => void;
  onClose?: () => void;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  isOpen,
  mode,
  initialPlayer,
  onSuccess,
  onClose,
}) => {
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<PlayerAvatarId>('owl');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setNickname(initialPlayer?.nickname ?? '');
    setAvatarId(initialPlayer?.avatarId ?? 'owl');
    setError('');
  }, [isOpen, initialPlayer]);

  if (!isOpen) return null;

  const selectedOption = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      const player =
        mode === 'create'
          ? await registerPlayerApi({ nickname, avatarId })
          : await updateMyProfileApi({ nickname, avatarId });
      onSuccess(player);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-profile-title"
    >
      <div className="glass-panel relative w-full max-w-md overflow-hidden rounded-3xl p-5 shadow-2xl sm:p-6">
        {/* Brilho ambiente inspirado no Quem Sou? */}
        <div className="pointer-events-none absolute -top-12 -left-12 h-32 w-32 rounded-full bg-cyan-500/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -right-12 h-32 w-32 rounded-full bg-indigo-500/20 blur-2xl" />

        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <PlayerAvatar avatarId={avatarId} size="lg" />
            <div>
              <span className="inline-block rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                {selectedOption.label}
              </span>
              <h2 id="player-profile-title" className="mt-0.5 text-lg font-black sm:text-xl">
                {mode === 'create' ? 'Crie seu perfil de jogador' : 'Editar perfil'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'create'
                  ? 'Escolha um apelido e personagem para jogar e entrar em salas.'
                  : 'Personalize seu apelido e personagem quando quiser.'}
              </p>
            </div>
          </div>
          {mode === 'edit' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar perfil"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="relative mt-5 space-y-4">
          <div>
            <label htmlFor="player-nickname-input" className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Apelido (2 a 24 caracteres)
            </label>
            <input
              id="player-nickname-input"
              type="text"
              maxLength={24}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setError('');
              }}
              placeholder="Ex.: Jogador_01"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:text-slate-400 caret-cyan-600 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/25 dark:border-slate-700/80 dark:bg-[#0b0f19]/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-cyan-400 dark:focus:bg-[#0b0f19]"
            />
          </div>

          <div>
            <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Escolha seu personagem
            </span>
            <div className="mt-2 grid grid-cols-4 gap-2.5">
              {AVATAR_OPTIONS.map((opt) => {
                const selected = avatarId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Avatar ${opt.label}`}
                    onClick={() => setAvatarId(opt.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-[11px] font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      selected
                        ? 'animate-avatar-pop border-cyan-500 bg-cyan-500/15 text-cyan-800 ring-2 ring-cyan-400/60 shadow-lg shadow-cyan-500/20 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-200'
                        : 'border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/60 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-700/80'
                    }`}
                  >
                    <PlayerAvatar avatarId={opt.id} size="md" />
                    <span className="truncate">{opt.label}</span>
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

          <div className="flex justify-end gap-2 pt-2">
            {mode === 'edit' && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:text-sm"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-60 sm:text-sm"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {mode === 'create' ? 'Salvar e jogar' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
