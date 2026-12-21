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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-profile-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-6 animate-fade-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PlayerAvatar avatarId={avatarId} size="md" />
            <div>
              <h2 id="player-profile-title" className="text-base font-extrabold sm:text-lg">
                {mode === 'create' ? 'Crie seu perfil de jogador' : 'Editar perfil'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'create'
                  ? 'Sem cadastro tradicional: escolha um apelido e avatar para salvar sua identidade.'
                  : 'Atualize seu apelido ou avatar a qualquer momento.'}
              </p>
            </div>
          </div>
          {mode === 'edit' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar perfil"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="player-nickname-input" className="block text-sm font-semibold">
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
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 caret-emerald-600 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:caret-emerald-400 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <span className="block text-sm font-semibold">Escolha seu avatar</span>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {AVATAR_OPTIONS.map((opt) => {
                const selected = avatarId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Avatar ${opt.label}`}
                    onClick={() => setAvatarId(opt.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold transition-all ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-800 ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    <PlayerAvatar avatarId={opt.id} size="sm" />
                    <span>{opt.label}</span>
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
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:text-sm"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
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
