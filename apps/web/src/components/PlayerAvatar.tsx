import React from 'react';
import type { PlayerAvatarId } from '../services/playerApi';

export interface AvatarOption {
  id: PlayerAvatarId;
  label: string;
  bgGradient: string;
  ringClass: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'owl',
    label: 'Coruja',
    bgGradient: 'from-emerald-400 to-teal-600',
    ringClass: 'ring-emerald-400/50',
  },
  {
    id: 'fox',
    label: 'Raposa',
    bgGradient: 'from-orange-400 to-rose-500',
    ringClass: 'ring-orange-400/50',
  },
  {
    id: 'cat',
    label: 'Gato',
    bgGradient: 'from-sky-400 to-blue-600',
    ringClass: 'ring-sky-400/50',
  },
  {
    id: 'dog',
    label: 'Cachorro',
    bgGradient: 'from-violet-400 to-purple-600',
    ringClass: 'ring-violet-400/50',
  },
  {
    id: 'rabbit',
    label: 'Coelho',
    bgGradient: 'from-pink-400 to-rose-600',
    ringClass: 'ring-pink-400/50',
  },
  {
    id: 'bear',
    label: 'Urso',
    bgGradient: 'from-amber-400 to-orange-600',
    ringClass: 'ring-amber-400/50',
  },
  {
    id: 'panda',
    label: 'Panda',
    bgGradient: 'from-slate-500 to-slate-800',
    ringClass: 'ring-slate-400/50',
  },
  {
    id: 'star',
    label: 'Estrela',
    bgGradient: 'from-indigo-400 to-cyan-500',
    ringClass: 'ring-cyan-400/50',
  },
];

const AvatarIllustration: React.FC<{ id: PlayerAvatarId }> = ({ id }) => {
  switch (id) {
    case 'owl':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          {/* Orelhas de pena */}
          <path d="M16 20 L22 10 L28 19 Z" fill="#0f766e" />
          <path d="M48 20 L42 10 L36 19 Z" fill="#0f766e" />
          {/* Cabeça */}
          <circle cx="32" cy="34" r="19" fill="#14b8a6" />
          {/* Máscara dos olhos */}
          <circle cx="24" cy="31" r="8.5" fill="#f0fdfa" />
          <circle cx="40" cy="31" r="8.5" fill="#f0fdfa" />
          <circle cx="25" cy="31" r="4" fill="#0f172a" />
          <circle cx="39" cy="31" r="4" fill="#0f172a" />
          <circle cx="26.2" cy="29.5" r="1.4" fill="#ffffff" />
          <circle cx="40.2" cy="29.5" r="1.4" fill="#ffffff" />
          {/* Bico */}
          <path d="M29 36 L35 36 L32 42 Z" fill="#f59e0b" />
          {/* Peito */}
          <ellipse cx="32" cy="49" rx="10" ry="5" fill="#99f6e4" opacity="0.8" />
        </svg>
      );
    case 'fox':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          {/* Orelhas pontudas */}
          <path d="M13 28 L17 10 L29 21 Z" fill="#ea580c" />
          <path d="M51 28 L47 10 L35 21 Z" fill="#ea580c" />
          <path d="M16 25 L19 14 L26 21 Z" fill="#fed7aa" />
          <path d="M48 25 L45 14 L38 21 Z" fill="#fed7aa" />
          {/* Rosto */}
          <ellipse cx="32" cy="35" rx="20" ry="17" fill="#f97316" />
          {/* Bochechas brancas */}
          <path d="M12 36 Q22 33 32 47 Q42 33 52 36 Q48 51 32 52 Q16 51 12 36 Z" fill="#fff7ed" />
          {/* Olhos */}
          <circle cx="24" cy="32" r="3.4" fill="#0f172a" />
          <circle cx="40" cy="32" r="3.4" fill="#0f172a" />
          <circle cx="25" cy="30.8" r="1.2" fill="#ffffff" />
          <circle cx="41" cy="30.8" r="1.2" fill="#ffffff" />
          {/* Focinho */}
          <ellipse cx="32" cy="43" rx="3.8" ry="2.6" fill="#0f172a" />
        </svg>
      );
    case 'cat':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <path d="M14 27 L17 11 L29 21 Z" fill="#0284c7" />
          <path d="M50 27 L47 11 L35 21 Z" fill="#0284c7" />
          <path d="M17 24 L19 15 L26 21 Z" fill="#fbcfe8" />
          <path d="M47 24 L45 15 L38 21 Z" fill="#fbcfe8" />
          <circle cx="32" cy="35" r="18" fill="#38bdf8" />
          <ellipse cx="32" cy="41" rx="9" ry="6.5" fill="#e0f2fe" />
          {/* Olhos */}
          <circle cx="24.5" cy="32" r="3.4" fill="#0f172a" />
          <circle cx="39.5" cy="32" r="3.4" fill="#0f172a" />
          <circle cx="25.5" cy="30.8" r="1.2" fill="#ffffff" />
          <circle cx="40.5" cy="30.8" r="1.2" fill="#ffffff" />
          {/* Nariz e bigodes */}
          <path d="M29.5 38 L34.5 38 L32 41 Z" fill="#f472b6" />
          <path d="M14 38 L22 39 M14 42 L22 41 M42 39 L50 38 M42 41 L50 42" stroke="#0c4a6e" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'dog':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          {/* Orelhas caídas */}
          <ellipse cx="14" cy="33" rx="6" ry="13" transform="rotate(14 14 33)" fill="#6d28d9" />
          <ellipse cx="50" cy="33" rx="6" ry="13" transform="rotate(-14 50 33)" fill="#6d28d9" />
          <circle cx="32" cy="34" r="18" fill="#a78bfa" />
          {/* Mancha no olho */}
          <circle cx="24" cy="31" r="6.5" fill="#7c3aed" opacity="0.55" />
          <ellipse cx="32" cy="42" rx="10" ry="7.5" fill="#ede9fe" />
          <circle cx="24" cy="31" r="3.4" fill="#0f172a" />
          <circle cx="40" cy="31" r="3.4" fill="#0f172a" />
          <circle cx="25" cy="29.8" r="1.2" fill="#ffffff" />
          <circle cx="41" cy="29.8" r="1.2" fill="#ffffff" />
          <ellipse cx="32" cy="39" rx="4.2" ry="3" fill="#0f172a" />
          <path d="M29 44 Q32 47 35 44" stroke="#0f172a" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'rabbit':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          {/* Orelhas longas */}
          <ellipse cx="23" cy="17" rx="5.5" ry="13" transform="rotate(-8 23 17)" fill="#f472b6" />
          <ellipse cx="41" cy="17" rx="5.5" ry="13" transform="rotate(8 41 17)" fill="#f472b6" />
          <ellipse cx="23" cy="18" rx="2.8" ry="8.5" transform="rotate(-8 23 18)" fill="#fce7f3" />
          <ellipse cx="41" cy="18" rx="2.8" ry="8.5" transform="rotate(8 41 18)" fill="#fce7f3" />
          <circle cx="32" cy="38" r="17" fill="#f9a8d4" />
          <circle cx="21" cy="40" r="3.5" fill="#fb7185" opacity="0.45" />
          <circle cx="43" cy="40" r="3.5" fill="#fb7185" opacity="0.45" />
          <circle cx="25" cy="35" r="3.2" fill="#0f172a" />
          <circle cx="39" cy="35" r="3.2" fill="#0f172a" />
          <circle cx="26" cy="33.8" r="1.1" fill="#ffffff" />
          <circle cx="40" cy="33.8" r="1.1" fill="#ffffff" />
          <ellipse cx="32" cy="40" rx="3" ry="2.2" fill="#be185d" />
          <path d="M29 44 Q32 47 35 44" stroke="#831843" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'bear':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <circle cx="17" cy="19" r="7.5" fill="#b45309" />
          <circle cx="47" cy="19" r="7.5" fill="#b45309" />
          <circle cx="17" cy="19" r="4" fill="#fde68a" />
          <circle cx="47" cy="19" r="4" fill="#fde68a" />
          <circle cx="32" cy="35" r="18.5" fill="#d97706" />
          <ellipse cx="32" cy="41" rx="9" ry="7" fill="#fef3c7" />
          <circle cx="24" cy="31" r="3.3" fill="#0f172a" />
          <circle cx="40" cy="31" r="3.3" fill="#0f172a" />
          <circle cx="25" cy="29.8" r="1.1" fill="#ffffff" />
          <circle cx="41" cy="29.8" r="1.1" fill="#ffffff" />
          <ellipse cx="32" cy="38.5" rx="4" ry="2.8" fill="#0f172a" />
          <path d="M28.5 43.5 Q32 46 35.5 43.5" stroke="#0f172a" strokeWidth="1.7" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'panda':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <circle cx="17" cy="19" r="7.5" fill="#0f172a" />
          <circle cx="47" cy="19" r="7.5" fill="#0f172a" />
          <circle cx="32" cy="35" r="18.5" fill="#f8fafc" />
          <ellipse cx="23.5" cy="32.5" rx="6" ry="7" transform="rotate(-18 23.5 32.5)" fill="#0f172a" />
          <ellipse cx="40.5" cy="32.5" rx="6" ry="7" transform="rotate(18 40.5 32.5)" fill="#0f172a" />
          <circle cx="24" cy="32" r="2.2" fill="#ffffff" />
          <circle cx="40" cy="32" r="2.2" fill="#ffffff" />
          <ellipse cx="32" cy="40.5" rx="3.8" ry="2.5" fill="#0f172a" />
          <circle cx="19" cy="41" r="2.8" fill="#fda4af" opacity="0.7" />
          <circle cx="45" cy="41" r="2.8" fill="#fda4af" opacity="0.7" />
        </svg>
      );
    case 'star':
    default:
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <path
            d="M32 10 L38.5 23.5 L53.5 25.5 L42.5 36 L45.2 51 L32 43.8 L18.8 51 L21.5 36 L10.5 25.5 L25.5 23.5 Z"
            fill="#fbbf24"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="26.5" cy="31" r="2.8" fill="#0f172a" />
          <circle cx="37.5" cy="31" r="2.8" fill="#0f172a" />
          <circle cx="27.3" cy="30" r="1" fill="#ffffff" />
          <circle cx="38.3" cy="30" r="1" fill="#ffffff" />
          <path d="M28 37 Q32 40.5 36 37" stroke="#0f172a" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
  }
};

export const PlayerAvatar: React.FC<{
  avatarId: PlayerAvatarId;
  size?: 'sm' | 'md' | 'lg';
}> = ({ avatarId, size = 'sm' }) => {
  const option = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];
  const sizeCls =
    size === 'sm' ? 'h-7 w-7 p-0.5' : size === 'md' ? 'h-11 w-11 p-1' : 'h-14 w-14 p-1';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br shadow-sm ring-1 ${sizeCls} ${option.bgGradient} ${option.ringClass}`}
      title={option.label}
    >
      <AvatarIllustration id={option.id} />
    </span>
  );
};
