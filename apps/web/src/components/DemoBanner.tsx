import React from 'react';
import { Info } from 'lucide-react';

interface DemoBannerProps {
  message?: string;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({
  message = 'Estrutura demonstrativa (Fase 1): a validação no dicionário oficial e o sorteio via BFS serão integrados nas Fases 2 a 4.',
}) => {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
};
