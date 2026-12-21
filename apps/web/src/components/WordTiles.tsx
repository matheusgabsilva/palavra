import React from 'react';

interface WordTilesProps {
  word: string;
  previousWord?: string;
  variant?: 'start' | 'target' | 'current' | 'step';
  size?: 'sm' | 'md' | 'lg';
}

export const WordTiles: React.FC<WordTilesProps> = ({
  word,
  previousWord,
  variant = 'step',
  size = 'md',
}) => {
  const letters = word.toUpperCase().split('');
  const prevLetters = previousWord ? previousWord.toUpperCase().split('') : [];

  const sizeClasses = {
    sm: 'h-8 w-8 sm:h-9 sm:w-9 text-sm sm:text-base rounded-lg',
    md: 'h-10 w-10 sm:h-11 sm:w-11 text-base sm:text-lg rounded-xl',
    lg: 'h-11 w-11 sm:h-13 sm:w-13 text-lg sm:text-xl rounded-xl',
  }[size];

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2" role="group" aria-label={`Palavra ${word.toUpperCase()}`}>
      {letters.map((letter, idx) => {
        const isChanged = previousWord !== undefined && prevLetters[idx] !== letter;

        let colorClasses =
          'border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

        if (variant === 'target') {
          colorClasses =
            'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-950/60 dark:text-amber-200';
        } else if (variant === 'start') {
          colorClasses =
            'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200';
        } else if (isChanged) {
          colorClasses =
            'border-emerald-500 bg-emerald-500 text-white shadow-sm shadow-emerald-500/20 animate-tile-pop';
        } else if (variant === 'current') {
          colorClasses =
            'border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-500/70 dark:bg-sky-950/50 dark:text-sky-100';
        }

        return (
          <span
            key={`${idx}-${letter}`}
            className={`inline-flex items-center justify-center border-2 font-mono font-bold uppercase tracking-wider transition-colors ${sizeClasses} ${colorClasses}`}
          >
            {letter}
          </span>
        );
      })}
    </div>
  );
};
