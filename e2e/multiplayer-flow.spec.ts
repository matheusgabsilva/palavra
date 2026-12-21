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

test.describe('Partidas Multiplayer por Turnos — Fase 14', () => {
  test('partida completa com 2 jogadores independentes: alternância em tempo real, bloqueio fora do turno, reconexão e vitória', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await onboardPlayer(pageA, 'Turn_Host_A');
      await onboardPlayer(pageB, 'Turn_Guest_B');

      // 1. Jogador A cria sala
      await pageA.getByRole('button', { name: /Criar sala/i }).click();
      await pageA.locator('form').getByRole('button', { name: /Criar sala/i }).click();
      await expect(pageA.getByRole('heading', { name: /Lobby da Sala/i })).toBeVisible();

      const roomCode = (await pageA.locator('span.font-mono.tracking-widest').first().innerText()).trim();

      // 2. Jogador B entra pelo código
      await pageB.getByRole('button', { name: /Entrar com código/i }).click();
      await pageB.getByLabel('Código da sala').fill(roomCode);
      await pageB.locator('form').getByRole('button', { name: /Entrar na sala/i }).click();
      await expect(pageB.getByText('Turn_Host_A')).toBeVisible();
      await expect(pageA.getByText('Turn_Guest_B')).toBeVisible();

      // 3. Host inicia partida
      await pageA.getByRole('button', { name: /Iniciar partida/i }).click();
      await expect(pageA.getByText(/Alvo da sala/i)).toBeVisible();
      await expect(pageB.getByText(/Alvo da sala/i)).toBeVisible();

      // 4. Verifica mesmo desafio (palavra inicial e alvo) para ambos
      const startA = await pageA.locator('[aria-label^="Palavra "]').nth(1).getAttribute('aria-label');
      const targetA = await pageA.locator('[aria-label^="Palavra "]').nth(0).getAttribute('aria-label');
      const startB = await pageB.locator('[aria-label^="Palavra "]').nth(1).getAttribute('aria-label');
      const targetB = await pageB.locator('[aria-label^="Palavra "]').nth(0).getAttribute('aria-label');
      expect(startA).toBe(startB);
      expect(targetA).toBe(targetB);

      const startWord = startA!.replace('Palavra ', '');
      const targetWord = targetA!.replace('Palavra ', '');
      const bfs = findShortestPath(graph, startWord, targetWord, { maxDepth: 7 });
      expect(bfs.found).toBe(true);
      const steps = bfs.path.slice(1); // passos até targetWord

      // 5. Jogador B fora do turno tem campo desabilitado
      await expect(pageB.locator('#mp-move-input')).toBeDisabled();
      await expect(pageB.getByText(/Vez de Turn_Host_A/i)).toBeVisible();

      // 6. Alternância real de turnos até a vitória
      for (let i = 0; i < steps.length; i++) {
        const currentPage = i % 2 === 0 ? pageA : pageB;
        const otherPage = i % 2 === 0 ? pageB : pageA;
        const word = steps[i];

        await expect(currentPage.locator('#mp-move-input')).toBeEnabled();
        await currentPage.locator('#mp-move-input').fill(word);
        await currentPage.getByRole('button', { name: /Enviar/i }).click();

        // Outro jogador recebe a atualização em tempo real via SSE
        await expect(otherPage.getByLabel(`Palavra ${word}`).first()).toBeVisible();

        // Testa reconexão após o primeiro passo (reload de B na URL /room/:code)
        if (i === 0 && steps.length > 1) {
          await pageB.reload();
          await expect(pageB.getByText(/Alvo da sala/i)).toBeVisible();
          await expect(pageB.getByLabel(`Palavra ${word}`).first()).toBeVisible();
        }
      }

      // 7. Ambos recebem resultado final de vitória e campo de jogada é encerrado
      await expect(pageA.getByRole('heading', { name: /venceu a partida!/i })).toBeVisible();
      await expect(pageB.getByRole('heading', { name: /venceu a partida!/i })).toBeVisible();
      await expect(pageA.locator('#mp-move-input')).toHaveCount(0);
      await expect(pageB.locator('#mp-move-input')).toHaveCount(0);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
