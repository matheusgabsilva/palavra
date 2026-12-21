import { test, expect, type Page } from '@playwright/test';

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

test.describe('Salas Multiplayer e Convites — Fase 13', () => {
  test('fluxo completo com 2 jogadores independentes: criação, entrada por código, SSE em tempo real, permissões de host, saída e encerramento', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      // 1. Jogador A e Jogador B criam suas identidades independentes
      await onboardPlayer(pageA, 'Anfitriao_A');
      await onboardPlayer(pageB, 'Convidado_B');

      // 2. Jogador A cria uma sala
      await pageA.getByRole('button', { name: /Criar sala/i }).click();
      await expect(pageA.getByRole('heading', { name: /Criar sala multiplayer/i })).toBeVisible();
      await pageA.locator('form').getByRole('button', { name: /Criar sala/i }).click();

      await expect(pageA.getByRole('heading', { name: /Lobby da Sala/i })).toBeVisible();
      const codeBadge = pageA.locator('span.font-mono.tracking-widest').first();
      const roomCode = (await codeBadge.innerText()).trim();
      expect(roomCode).toHaveLength(5);

      // QR Code e link de convite visíveis
      await expect(pageA.getByLabel(`QR Code de convite para a sala ${roomCode}`)).toBeVisible();

      // 3. Jogador B entra pelo código
      await pageB.getByRole('button', { name: /Entrar com código/i }).click();
      await pageB.getByLabel('Código da sala').fill(roomCode);
      await pageB.locator('form').getByRole('button', { name: /Entrar na sala/i }).click();

      await expect(pageB.getByRole('heading', { name: /Lobby da Sala/i })).toBeVisible();

      // 4. Ambos visualizam os dois participantes em tempo real (SSE)
      await expect(pageA.getByText('Convidado_B')).toBeVisible();
      await expect(pageB.getByText('Anfitriao_A')).toBeVisible();

      // 5. Host (A) altera dificuldade para Médio e Participante (B) vê em tempo real
      await pageA.getByLabel('Alterar dificuldade').selectOption('medio');
      await expect(pageB.getByRole('heading', { name: /Médio \(5 letras\)/i })).toBeVisible();

      // 6. Participante (B) NÃO vê controles exclusivos do anfitrião
      await expect(pageB.getByLabel('Alterar dificuldade')).toHaveCount(0);
      await expect(pageB.getByRole('button', { name: /Encerrar sala/i })).toHaveCount(0);

      // 7. Participante (B) sai da sala e Jogador A vê atualização em tempo real
      await pageB.getByRole('button', { name: /Sair da sala/i }).click();
      await expect(pageB.getByRole('heading', { name: /Transforme uma palavra na outra/i })).toBeVisible();
      await expect(pageA.getByText('Convidado_B')).toHaveCount(0);

      // 8. Host (A) encerra a sala
      await pageA.getByRole('button', { name: /Encerrar sala/i }).click();
      await expect(pageA.getByRole('heading', { name: /Transforme uma palavra na outra/i })).toBeVisible();
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
