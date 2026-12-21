import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Star, Trophy, X } from 'lucide-react';
import { WordTiles } from './WordTiles';

export const TUTORIAL_STORAGE_KEY = 'chegar_tutorial_dismissed';

interface TutorialStep {
  title: string;
  description: string;
  visual?: React.ReactNode;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Objetivo do jogo',
    description:
      'Transforme a palavra inicial na palavra-alvo formando uma escada de palavras válidas em português.',
    visual: (
      <div className="flex flex-col items-center gap-2">
        <WordTiles word="CASA" variant="start" size="sm" />
        <span className="text-xs font-semibold text-slate-400">↓ até chegar em</span>
        <WordTiles word="SOPA" variant="target" size="sm" />
      </div>
    ),
  },
  {
    title: 'Troque exatamente 1 letra por jogada',
    description:
      'A cada passo, você deve mudar apenas uma única letra da palavra atual, mantendo a posição das demais.',
    visual: (
      <div className="flex flex-col items-center gap-2">
        <WordTiles word="SINO" variant="start" size="sm" />
        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          Troca I → O
        </span>
        <WordTiles word="SONO" previousWord="SINO" size="sm" />
      </div>
    ),
  },
  {
    title: 'Palavras válidas no dicionário',
    description:
      'Todas as palavras digitadas precisam existir no dicionário aprovado. Acentos são normalizados automaticamente.',
  },
  {
    title: 'Não repita palavras',
    description:
      'Cada palavra da escada deve ser única na partida atual. Você pode usar Desfazer se quiser tentar outro caminho.',
  },
  {
    title: 'Alcance o alvo dentro do limite',
    description:
      'Você vence assim que digitar a palavra-alvo antes de esgotar o limite de saltos da dificuldade.',
    visual: (
      <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <Trophy className="h-4 w-4" aria-hidden="true" />
        Alvo alcançado = Vitória!
      </div>
    ),
  },
  {
    title: 'Menos saltos, mais estrelas',
    description:
      'Ao vencer, você ganha até 3 estrelas. Igualar o menor caminho calculado pelo motor garante pontuação máxima.',
    visual: (
      <div className="flex items-center justify-center gap-1.5 text-amber-400" aria-hidden="true">
        <Star className="h-6 w-6 fill-current" />
        <Star className="h-6 w-6 fill-current" />
        <Star className="h-6 w-6 fill-current" />
      </div>
    ),
  },
];

interface TutorialModalProps {
  isOpen: boolean;
  onClose: (dontShowAgain: boolean) => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({ isOpen, onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStepIndex(0);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose(dontShowAgain);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, dontShowAgain, onClose]);

  if (!isOpen) return null;

  const step = TUTORIAL_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
      onClick={() => onClose(dontShowAgain)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-6 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Como jogar • Passo {stepIndex + 1} de {TUTORIAL_STEPS.length}
              </span>
              <h2 id="tutorial-modal-title" className="text-base font-extrabold sm:text-lg">
                {step.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onClose(dontShowAgain)}
            aria-label="Fechar tutorial"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {step.description}
        </p>

        {step.visual && (
          <div className="mt-4 flex min-h-24 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            {step.visual}
          </div>
        )}

        {/* Indicadores de progresso */}
        <div className="mt-5 flex justify-center gap-1.5" aria-hidden="true">
          {TUTORIAL_STEPS.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-6 bg-emerald-600 dark:bg-emerald-400'
                  : 'w-1.5 bg-slate-200 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          Não mostrar novamente ao abrir o jogo
        </label>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            disabled={isFirst}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:text-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={() => onClose(dontShowAgain)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 sm:text-sm"
            >
              Entendi, vamos jogar
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 sm:text-sm"
            >
              Próximo
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
