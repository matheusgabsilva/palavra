import { test, expect } from '@playwright/test';

test.describe('Chegar na Palavra — Fluxo E2E Real', () => {
  test('fluxo completo: dificuldade, validação, sorteio, re-sorteio, jogada, desfazer, reiniciar, desistir e recuperação', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: number[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(res.status());
    });

    // 1. Abertura da aplicação
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Transforme uma palavra na outra/i })).toBeVisible();

    // 2. Seleção de dificuldade (Médio -> Fácil)
    await page.getByRole('button', { name: /Médio/i }).click();
    await page.getByRole('button', { name: /Fácil/i }).click();
    await page.getByRole('button', { name: /Continuar para preparação/i }).click();

    // 3 e 4. Digitação e validação da palavra inicial (erro e depois sucesso)
    const input = page.getByLabel('Digite a palavra inicial');
    await input.fill('SINOS');
    await page.getByRole('button', { name: /Validar palavra/i }).click();
    await expect(page.getByRole('alert')).toContainText('precisa ter 4 letras');

    await input.fill('SINO');
    await page.getByRole('button', { name: /Validar palavra/i }).click();
    await expect(page.getByRole('alert')).toContainText('Palavra aceita!');

    // 5 e 6. Sorteio e Re-sorteio do destino
    await page.getByRole('button', { name: /Sortear palavra final/i }).click();
    const targetGroup = page.locator('[aria-label^="Palavra "]').first();
    await expect(targetGroup).toBeVisible();
    const firstTarget = await targetGroup.getAttribute('aria-label');

    await page.getByRole('button', { name: /Sortear outra/i }).click();
    await expect(targetGroup).not.toHaveAttribute('aria-label', firstTarget!);

    // 7. Início da partida
    await page.getByRole('button', { name: /Iniciar partida/i }).click();
    await expect(page.getByText('Saltos utilizados')).toBeVisible();

    // 8. Inserção de uma jogada válida (SINO -> SONO)
    const moveInput = page.getByLabel(/Próxima palavra/i);
    await moveInput.fill('SONO');
    await page.getByRole('button', { name: /Enviar/i }).click();
    await expect(page.getByLabel('Palavra SONO')).toBeVisible();

    // 14. Recuperar partida após reload da página (via ?game=<id> + GET /api/v1/games/:id)
    await page.reload();
    await expect(page.getByLabel('Palavra SONO')).toBeVisible();

    // 9. Desfazer jogada
    await page.getByRole('button', { name: /Desfazer/i }).click();
    await expect(page.getByLabel('Palavra SONO')).toHaveCount(0);

    // 10. Inserir jogada e Reiniciar partida
    await moveInput.fill('SONO');
    await page.getByRole('button', { name: /Enviar/i }).click();
    await expect(page.getByLabel('Palavra SONO')).toBeVisible();
    await page.getByRole('button', { name: /Reiniciar/i }).click();
    await expect(page.getByLabel('Palavra SONO')).toHaveCount(0);

    // 11. Desistir
    await page.getByRole('button', { name: /Desistir/i }).click();
    await expect(page.getByRole('heading', { name: /Partida encerrada/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('conclusão de partida com vitória e exibição de estrelas contra PostgreSQL real', async ({
    page,
    request,
  }) => {
    const createRes = await request.post('http://localhost:3333/api/v1/games', {
      data: {
        difficulty: 'facil',
        startWord: 'LADO',
        targetWord: 'FIGO',
      },
    });
    expect(createRes.status()).toBe(201);
    const { game } = await createRes.json();

    await page.goto(`/?game=${game.id}`);
    await expect(page.getByLabel('Palavra LADO')).toBeVisible();

    const moveInput = page.getByLabel(/Próxima palavra/i);
    await moveInput.fill('LIDO');
    await page.getByRole('button', { name: /Enviar/i }).click();
    await expect(page.getByLabel('Palavra LIDO')).toBeVisible();

    await moveInput.fill('LIGO');
    await page.getByRole('button', { name: /Enviar/i }).click();
    await expect(page.getByLabel('Palavra LIGO')).toBeVisible();

    await moveInput.fill('FIGO');
    await page.getByRole('button', { name: /Enviar/i }).click();

    await expect(page.getByRole('heading', { name: /Você chegou na palavra!/i })).toBeVisible();
    await expect(page.getByLabel('Avaliação: 3 de 3 estrelas')).toBeVisible();
  });
});
