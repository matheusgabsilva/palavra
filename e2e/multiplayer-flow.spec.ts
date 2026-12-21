import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { findShortestPath } from '@chegar/game-engine';
import { loadWordGraphFromConsolidated } from '../apps/api/src/modules/challenges/lexicalLoader.js';

const { graph } = loadWordGraphFromConsolidated(path.resolve(process.cwd()));

async function onboardPlayer(page: Page, nickname: string) {
  await page.goto('/');
  const nickInput = page.getByLabel(/Apelido/i);
  await expect(nickInput).toBeVisible();
  await nickInput.fill(nickname);
  await page.getByRole('button', { name: /Salvar e jogar/i }).click();
  await expect(nickInput).toHaveCount(0);

  const closeTutorial = page.getByRole('button', { name: 'Fechar tutorial' });
  await expect(closeTutorial).toBeVisible();
  await page.getByLabel(/Não mostrar novamente/i).check();
  await closeTutorial.click();
}

test.describe('Duelo Multiplayer por Pontuação — Fase 21', () => {
  test('duelo simultâneo com 2 jogadores independentes: metas, pontuação, privacidade, reload e transição automática entre desafios', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await onboardPlayer(pageA, 'Duel_Host_A');
      await onboardPlayer(pageB, 'Duel_Guest_B');

      // 1. Jogador A cria sala na modalidade Rápida (1.000 pts)
      await pageA.getByRole('button', { name: /Criar sala/i }).click();
      await pageA.getByRole('button', { name: /Rápida/i }).click();
      await pageA.locator('form').getByRole('button', { name: /Criar sala/i }).click();
      await expect(pageA.getByRole('heading', { name: /Lobby da Sala/i })).toBeVisible();
      await expect(pageA.getByText(/Rápida • Meta: 1\.000 pts/i)).toBeVisible();

      const roomCode = (await pageA.locator('span.font-mono.tracking-widest').first().innerText()).trim();

      // 2. Jogador B entra pelo código
      await pageB.getByRole('button', { name: /Entrar com código/i }).click();
      await pageB.getByLabel('Código da sala').fill(roomCode);
      await pageB.locator('form').getByRole('button', { name: /Entrar na sala/i }).click();
      await expect(pageB.getByText('Duel_Host_A')).toBeVisible();
      await expect(pageA.getByText('Duel_Guest_B')).toBeVisible();

      // 3. Host inicia duelo
      await pageA.getByRole('button', { name: /Iniciar duelo/i }).click();
      await expect(pageA.getByText('Desafio #1', { exact: true })).toBeVisible();
      await expect(pageB.getByText('Desafio #1', { exact: true })).toBeVisible();

      // 4. Ambos recebem exatamente o mesmo desafio e ambos têm o campo habilitado simultaneamente
      const startA = await pageA.locator('[aria-label^="Palavra "]').nth(1).getAttribute('aria-label');
      const targetA = await pageA.locator('[aria-label^="Palavra "]').nth(0).getAttribute('aria-label');
      const startB = await pageB.locator('[aria-label^="Palavra "]').nth(1).getAttribute('aria-label');
      const targetB = await pageB.locator('[aria-label^="Palavra "]').nth(0).getAttribute('aria-label');
      expect(startA).toBe(startB);
      expect(targetA).toBe(targetB);

      await expect(pageA.locator('#duel-move-input')).toBeEnabled();
      await expect(pageB.locator('#duel-move-input')).toBeEnabled();

      // Sem overflow horizontal
      const hasOverflowA = await pageA.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasOverflowA).toBe(false);

      const startWord = startA!.replace('Palavra ', '');
      const targetWord = targetA!.replace('Palavra ', '');
      const bfs = findShortestPath(graph, startWord, targetWord, { maxDepth: 7 });
      expect(bfs.found).toBe(true);
      const steps = bfs.path.slice(1);

      // 5. Jogador A resolve o Desafio #1 (com 1 tentativa inválida antes para testar penalidade individual)
      await pageA.locator('#duel-move-input').fill('ZZZZ');
      await pageA.getByRole('button', { name: /Enviar/i }).click();
      await expect(pageA.getByRole('alert')).toBeVisible();

      for (const word of steps) {
        await pageA.locator('#duel-move-input').fill(word);
        await pageA.getByRole('button', { name: /Enviar/i }).click();
      }
      await expect(pageA.getByText(/Desafio concluído!/i)).toBeVisible();
      // Jogador B vê que A concluiu, mas continua jogando o seu próprio tabuleiro
      await expect(pageB.getByText(/Concluiu \(\+/i)).toBeVisible();

      // 6. Jogador B recarrega a página no meio do desafio e recupera seu estado
      await pageB.reload();
      await expect(pageB.getByText('Desafio #1', { exact: true })).toBeVisible();
      await expect(pageB.locator('#duel-move-input')).toBeEnabled();

      // 7. Jogador B conclui o Desafio #1 -> resultado aparece e Desafio #2 abre automaticamente!
      for (const word of steps) {
        await pageB.locator('#duel-move-input').fill(word);
        await pageB.getByRole('button', { name: /Enviar/i }).click();
      }

      await expect(pageA.getByText('Desafio #2', { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(pageB.getByText('Desafio #2', { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(pageA.locator('#duel-move-input')).toBeEnabled();
      await expect(pageB.locator('#duel-move-input')).toBeEnabled();
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
