import { test, expect } from '@playwright/test';

async function completeOnboardingIfPresent(page: import('@playwright/test').Page) {
  const nickInput = page.getByLabel(/Apelido/i);
  if (await nickInput.isVisible()) {
    await nickInput.fill('Jogador E2E');
    await page.getByRole('button', { name: /Salvar e jogar/i }).click();
    await expect(nickInput).toHaveCount(0);
  }
  const closeTutorial = page.getByRole('button', { name: 'Fechar tutorial' });
  await expect(closeTutorial).toBeVisible();
  await closeTutorial.click();
}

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

    // 1. Abertura da aplicação, perfil inicial e fechamento do tutorial
    await page.goto('/');
    await completeOnboardingIfPresent(page);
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

  test('modo personalizado: alternância, validação de erros e partida completa (LADO -> FIGO)', async ({
    page,
  }) => {
    await page.goto('/');
    await completeOnboardingIfPresent(page);
    await page.getByRole('button', { name: /Fácil/i }).click();
    await page.getByRole('button', { name: /Continuar para preparação/i }).click();

    await page.getByRole('button', { name: /Escolher minhas palavras/i }).click();

    const startInput = page.getByLabel('Palavra inicial');
    const targetInput = page.getByLabel('Palavra-alvo');

    // Erro: palavras iguais
    await startInput.fill('LADO');
    await targetInput.fill('LADO');
    await page.getByRole('button', { name: /Validar desafio/i }).click();
    await expect(page.getByRole('alert')).toContainText('não podem ser iguais');

    // Erro: palavra inexistente
    await targetInput.fill('ZZZZ');
    await page.getByRole('button', { name: /Validar desafio/i }).click();
    await expect(page.getByRole('alert')).toContainText('não está no dicionário aprovado');

    // Válido: LADO -> FIGO
    await targetInput.fill('FIGO');
    await page.getByRole('button', { name: /Validar desafio/i }).click();
    await expect(page.getByRole('alert')).toContainText('Desafio personalizado válido');

    await page.getByRole('button', { name: /Iniciar desafio personalizado/i }).click();
    await expect(page.getByText('Saltos utilizados')).toBeVisible();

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
  });

  test('tutorial interativo, preferência de áudio, contraste em tema escuro e ausência de overflow', async ({
    page,
  }) => {
    await page.goto('/');
    const nickInput = page.getByLabel(/Apelido/i);
    if (await nickInput.isVisible()) {
      await nickInput.fill('Jogador Tutorial');
      await page.getByRole('button', { name: /Salvar e jogar/i }).click();
    }

    // Tutorial abre automaticamente na primeira visita após criar perfil
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText(/Passo 1 de 6/i)).toBeVisible();

    await page.getByRole('button', { name: /Próximo/i }).click();
    await expect(page.getByText(/Passo 2 de 6/i)).toBeVisible();

    await page.getByRole('button', { name: /Voltar/i }).click();
    await expect(page.getByText(/Passo 1 de 6/i)).toBeVisible();

    // Marcar "Não mostrar novamente" e fechar
    await page.getByLabel(/Não mostrar novamente/i).check();
    await page.getByRole('button', { name: 'Fechar tutorial' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Reload: não deve reabrir automaticamente
    await page.reload();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Reabrir pelo botão do header
    await page.getByRole('button', { name: 'Abrir tutorial' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Fechar tutorial' }).click();

    // Alternar áudio e verificar persistência após reload
    const soundBtn = page.getByRole('button', { name: /efeitos sonoros/i });
    await expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
    await soundBtn.click();
    await expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await expect(page.getByRole('button', { name: /efeitos sonoros/i })).toHaveAttribute('aria-pressed', 'false');

    // Verificar ausência de overflow horizontal
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);

    // Verificar contraste do campo Próxima palavra em tema escuro com foco
    await page.getByRole('button', { name: /Ativar tema escuro/i }).click();
    await page.getByRole('button', { name: /Continuar para preparação/i }).click();
    await page.getByRole('button', { name: /Escolher minhas palavras/i }).click();
    await page.getByLabel('Palavra inicial').fill('LADO');
    await page.getByLabel('Palavra-alvo').fill('FIGO');
    await page.getByRole('button', { name: /Iniciar desafio personalizado/i }).click();

    const moveInput = page.getByLabel(/Próxima palavra/i);
    await moveInput.focus();
    const colors = await moveInput.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return { bg: style.backgroundColor, color: style.color };
    });
    expect(colors.bg).not.toBe('rgb(255, 255, 255)');
    expect(colors.bg).not.toBe(colors.color);
  });

  test('identidade do jogador: criação, persistência após reload, edição de perfil e continuidade no jogo', async ({
    page,
  }) => {
    await page.goto('/');

    // Primeiro acesso: cria perfil com apelido e avatar
    await page.getByLabel(/Apelido/i).fill(' Explorador ');
    await page.getByRole('button', { name: 'Avatar Raposa' }).click();
    await page.getByRole('button', { name: /Salvar e jogar/i }).click();

    const closeTutorial = page.getByRole('button', { name: 'Fechar tutorial' });
    await expect(closeTutorial).toBeVisible();
    await page.getByLabel(/Não mostrar novamente/i).check();
    await closeTutorial.click();

    const profileChip = page.getByRole('button', { name: /Editar perfil de Explorador/i });
    await expect(profileChip).toBeVisible();

    // Reload: recupera automaticamente sem pedir apelido novamente
    await page.reload();
    await expect(page.getByRole('button', { name: /Editar perfil de Explorador/i })).toBeVisible();

    // Edita apelido e avatar
    await page.getByRole('button', { name: /Editar perfil de Explorador/i }).click();
    await page.getByLabel(/Apelido/i).fill('Mestre_Palavras');
    await page.getByRole('button', { name: 'Avatar Estrela' }).click();
    await page.getByRole('button', { name: /Salvar alterações/i }).click();

    await expect(page.getByRole('button', { name: /Editar perfil de Mestre_Palavras/i })).toBeVisible();

    // Reload: alteração persiste no PostgreSQL
    await page.reload();
    await expect(page.getByRole('button', { name: /Editar perfil de Mestre_Palavras/i })).toBeVisible();

    // Continuidade do jogo individual
    await page.getByRole('button', { name: /Continuar para preparação/i }).click();
    await expect(page.getByRole('heading', { name: /Preparação do desafio/i })).toBeVisible();
  });
});
