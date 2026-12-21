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

      // Verifica placar permanente e ausência de overflow horizontal
      await expect(pageA.getByText(/Rodada 1/i)).toBeVisible();
      await expect(pageA.getByText(/Melhor de 3/i)).toBeVisible();
      const hasOverflowA = await pageA.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasOverflowA).toBe(false);

      // Helper para jogar a rodada atual até finalizar (com reconexão no meio da Rodada 1)
      const playCurrentRound = async (roundNum: number) => {
        const sA = await pageA.locator('[aria-label^="Palavra "]').nth(1).getAttribute('aria-label');
        const tA = await pageA.locator('[aria-label^="Palavra "]').nth(0).getAttribute('aria-label');
        const sWord = sA!.replace('Palavra ', '');
        const tWord = tA!.replace('Palavra ', '');
        const roundBfs = findShortestPath(graph, sWord, tWord, { maxDepth: 7 });
        expect(roundBfs.found).toBe(true);
        const roundSteps = roundBfs.path.slice(1);

        for (let i = 0; i < roundSteps.length; i++) {
          // Aguarda até que exatamente um dos dois jogadores esteja com "Sua vez!" ativo
          await expect
            .poll(async () => {
              const aTurn = await pageA.getByText(/Sua vez!/i).isVisible();
              const bTurn = await pageB.getByText(/Sua vez!/i).isVisible();
              return aTurn ? 'A' : bTurn ? 'B' : null;
            })
            .not.toBeNull();

          const aTurn = await pageA.getByText(/Sua vez!/i).isVisible();
          const currentPage = aTurn ? pageA : pageB;
          const otherPage = aTurn ? pageB : pageA;
          const word = roundSteps[i];

          await expect(currentPage.locator('#mp-move-input')).toBeEnabled();
          await currentPage.locator('#mp-move-input').fill(word);
          await currentPage.getByRole('button', { name: /Enviar/i }).click();

          await expect(otherPage.getByLabel(`Palavra ${word}`).first()).toBeVisible();

          if (roundNum === 1 && i === 0 && roundSteps.length > 1) {
            await pageB.reload();
            await expect(pageB.getByText(/Alvo da sala/i)).toBeVisible();
            await expect(pageB.getByLabel(`Palavra ${word}`).first()).toBeVisible();
          }
        }

        // Aguarda o resultado da rodada ou da série renderizar em ambas as telas
        await expect(
          pageA.getByRole('heading', { name: /venceu a rodada!|campeão da série!/i })
        ).toBeVisible();
        await expect(
          pageB.getByRole('heading', { name: /venceu a rodada!|campeão da série!/i })
        ).toBeVisible();
      };

      // 6. Joga rodadas até definir o campeão da série Melhor de 3 (2 vitórias)
      await playCurrentRound(1);

      let roundCounter = 1;
      while ((await pageA.getByRole('heading', { name: /campeão da série!/i }).count()) === 0) {
        roundCounter += 1;
        await expect(pageB.getByText(/Aguardando o anfitrião iniciar a próxima rodada/i)).toBeVisible();
        await pageA.getByRole('button', { name: /Próxima rodada/i }).click();
        await expect(pageA.getByText(new RegExp(`Rodada ${roundCounter}`, 'i'))).toBeVisible();
        await expect(pageB.getByText(new RegExp(`Rodada ${roundCounter}`, 'i'))).toBeVisible();
        await playCurrentRound(roundCounter);
      }

      // 7. Tela de campeão, histórico das rodadas e Nova série na mesma sala
      await expect(pageA.getByRole('heading', { name: /campeão da série!/i })).toBeVisible();
      await expect(pageB.getByRole('heading', { name: /campeão da série!/i })).toBeVisible();
      await expect(pageA.getByText(/Histórico das rodadas/i)).toBeVisible();
      await expect(pageA.locator('#mp-move-input')).toHaveCount(0);
      await expect(pageB.locator('#mp-move-input')).toHaveCount(0);

      // Host inicia Nova série na mesma sala -> placar zerado e Rodada 1 para ambos
      await pageA.getByRole('button', { name: /Nova série/i }).click();
      await expect(pageA.getByText(/Rodada 1/i)).toBeVisible();
      await expect(pageB.getByText(/Rodada 1/i)).toBeVisible();
      await expect(pageA.locator('#mp-move-input')).toBeVisible();
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
