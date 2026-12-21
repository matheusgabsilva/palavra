import React from 'react';
import { Bird, Cat, Dog, Flame, PawPrint, Rabbit, Sparkles, Star } from 'lucide-react';
import type { PlayerAvatarId } from '../services/playerApi';

export interface AvatarOption {
  id: PlayerAvatarId;
  label: string;
  classes: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'owl',
    label: 'Coruja',
    classes: 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700',
    Icon: Bird,
  },
  {
    id: 'fox',
    label: 'Raposa',
    classes: 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700',
    Icon: Flame,
  },
  {
    id: 'cat',
    label: 'Gato',
    classes: 'bg-sky-100 text-sky-700 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-700',
    Icon: Cat,
  },
  {
    id: 'dog',
    label: 'Cachorro',
    classes: 'bg-violet-100 text-violet-700 border-violet-300 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-700',
    Icon: Dog,
  },
  {
    id: 'rabbit',
    label: 'Coelho',
    classes: 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700',
    Icon: Rabbit,
  },
  {
    id: 'bear',
    label: 'Urso',
    classes: 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-700',
    Icon: PawPrint,
  },
  {
    id: 'panda',
    label: 'Panda',
    classes: 'bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    Icon: Sparkles,
  },
  {
    id: 'star',
    label: 'Estrela',
    classes: 'bg-indigo-100 text-indigo-700 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-700',
    Icon: Star,
  },
];

export const PlayerAvatar: React.FC<{
  avatarId: PlayerAvatarId;
  size?: 'sm' | 'md';
}> = ({ avatarId, size = 'sm' }) => {
  const option = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];
  const { Icon } = option;
  const sizeCls = size === 'sm' ? 'h-7 w-7' : 'h-10 w-10';
  const iconCls = size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border ${sizeCls} ${option.classes}`}
      title={option.label}
    >
      <Icon className={iconCls} aria-hidden={true} />
    </span>
  );
};
