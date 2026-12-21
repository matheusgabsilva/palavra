import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDuelScore,
  DUEL_TARGET_MODES,
  isValidDuelTargetMode,
} from '../dist/index.js';

describe('Duelo por Pontuação — Fórmula Quem Sou Eu? (Fase 21)', () => {
  it('deve validar as quatro metas oficiais (1k, 2k, 3k, 5k)', () => {
    assert.equal(DUEL_TARGET_MODES.quick.targetScore, 1000);
    assert.equal(DUEL_TARGET_MODES.classic.targetScore, 2000);
    assert.equal(DUEL_TARGET_MODES.competitive.targetScore, 3000);
    assert.equal(DUEL_TARGET_MODES.long.targetScore, 5000);
    assert.equal(isValidDuelTargetMode('quick'), true);
    assert.equal(isValidDuelTargetMode('classic'), true);
    assert.equal(isValidDuelTargetMode('competitive'), true);
    assert.equal(isValidDuelTargetMode('long'), true);
    assert.equal(isValidDuelTargetMode('best_of_3'), false);
  });

  it('deve reproduzir exatamente a fórmula para 60s, 45s, 30s, 15s, 1s e 0s', () => {
    assert.deepEqual(calculateDuelScore(1, 60), { base: 100, bonus: 100, earnedPoints: 200 });
    assert.deepEqual(calculateDuelScore(1, 45), { base: 100, bonus: 75, earnedPoints: 175 });
    assert.deepEqual(calculateDuelScore(1, 30), { base: 100, bonus: 50, earnedPoints: 150 });
    assert.deepEqual(calculateDuelScore(1, 15), { base: 100, bonus: 25, earnedPoints: 125 });
    assert.deepEqual(calculateDuelScore(1, 1), { base: 100, bonus: 2, earnedPoints: 102 });
    assert.deepEqual(calculateDuelScore(1, 0), { base: 100, bonus: 0, earnedPoints: 100 });
  });

  it('deve aplicar corretamente redução por tentativas (1, 2, 5, 10+) sem pontuação negativa', () => {
    assert.deepEqual(calculateDuelScore(1, 30), { base: 100, bonus: 50, earnedPoints: 150 });
    assert.deepEqual(calculateDuelScore(2, 30), { base: 90, bonus: 50, earnedPoints: 140 });
    assert.deepEqual(calculateDuelScore(5, 30), { base: 60, bonus: 50, earnedPoints: 110 });
    assert.deepEqual(calculateDuelScore(10, 30), { base: 10, bonus: 50, earnedPoints: 60 });
    assert.deepEqual(calculateDuelScore(11, 0), { base: 0, bonus: 0, earnedPoints: 0 });
    assert.deepEqual(calculateDuelScore(25, 0), { base: 0, bonus: 0, earnedPoints: 0 });
  });

  it('deve limitar bônus a 60 segundos e não permitir tempo negativo', () => {
    assert.deepEqual(calculateDuelScore(1, 120), { base: 100, bonus: 100, earnedPoints: 200 });
    assert.deepEqual(calculateDuelScore(1, -10), { base: 100, bonus: 0, earnedPoints: 100 });
  });
});
