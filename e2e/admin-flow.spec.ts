import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

function readEnvVarFromRoot(name: string): string {
  const envPath = path.resolve(process.cwd(), '.env');
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith(`${name}=`)) {
      return line.slice(name.length + 1).trim();
    }
  }
  return '';
}

test.describe('Painel Administrativo — Homologação Real Fase 6.1', () => {
  test('autenticação, dashboard, gestão de palavras, filtros, modais, curadoria Gemini (2 palavras) e logout', async ({
    page,
  }) => {
    const adminKey = readEnvVarFromRoot('ADMIN_API_KEY');
    expect(adminKey.length).toBeGreaterThan(0);

    const pageErrors: string[] = [];
    const serverErrors: number[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(res.status());
    });

    // 1. Acessar /admin
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Acesso Administrativo' })).toBeVisible();

    // 2. Testar chave inválida
    await page.getByLabel('Chave administrativa').fill('chave-incorreta-teste');
    await page.getByRole('button', { name: /Entrar no painel/i }).click();
    await expect(page.getByRole('alert')).toContainText('Chave administrativa inválida');

    // 3. Login com chave real do .env
    await page.getByLabel('Chave administrativa').fill(adminKey);
    await page.getByRole('button', { name: /Entrar no painel/i }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard de Curadoria' })).toBeVisible();

    // 4. Reload e persistência da sessão (cookie HttpOnly)
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dashboard de Curadoria' })).toBeVisible();
    await expect(page.getByText('Analisadas (IA)')).toBeVisible();
    await expect(page.getByText('Consumo de Tokens (IA)')).toBeVisible();

    const clickNav = async (label: string) => {
      const openMenuBtn = page.getByRole('button', { name: 'Abrir menu' });
      if (await openMenuBtn.isVisible()) {
        await openMenuBtn.click();
      }
      await page.getByRole('button', { name: label }).click();
    };

    // 5. Gestão de palavras + busca + filtros + ordenação
    await clickNav('Curadoria de Palavras');
    await expect(page.getByRole('heading', { name: 'Gestão de Curadoria Lexical' })).toBeVisible();

    await page.getByPlaceholder('Buscar palavra...').fill('SINO');
    await expect(page.getByText('SINO', { exact: true })).toBeVisible();

    await page.getByLabel('Filtrar por categoria').selectOption('common');
    await page.getByLabel('Ordenação').selectOption('familiarity:desc');
    await expect(page.getByText('SINO', { exact: true })).toBeVisible();

    // 6. Editar observação em modal e salvar
    await page.getByRole('button', { name: 'Editar' }).first().click();
    await expect(page.getByRole('heading', { name: /Editar SINO/i })).toBeVisible();
    await page.locator('form textarea').fill('Observação homologação 6.1');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText(/Metadados de SINO salvos/i)).toBeVisible();

    // 7. Modal de confirmação de rejeição (abrir e cancelar)
    await page.getByRole('button', { name: 'Rejeitar' }).first().click();
    await expect(page.getByRole('heading', { name: 'Confirmar rejeição' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();

    // 8. Aprovar SINO e depois restaurar para pending_review
    await page.getByRole('button', { name: 'Aprovar' }).first().click();
    await expect(page.getByText(/atualizada para "approved"/i)).toBeVisible();
    await page.getByRole('button', { name: 'Revisar depois' }).first().click();
    await expect(page.getByText(/atualizada para "pending_review"/i)).toBeVisible();

    // 9. Avaliação de desafios
    await clickNav('Avaliação de Desafios');
    await expect(page.getByRole('heading', { name: 'Avaliações de Desafios (IA)' })).toBeVisible();

    // 10. Executar curadoria Gemini real (máx. 2 palavras: CASA, BOLA)
    await clickNav('Executar Curadoria');
    await expect(page.getByRole('heading', { name: 'Executar Curadoria Sob Demanda' })).toBeVisible();
    await page.getByLabel(/Ou informe palavras específicas/i).fill('CASA, BOLA');
    await page.getByRole('button', { name: 'Iniciar processamento' }).click();
    await expect(page.getByRole('heading', { name: 'Resultado do Lote' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/Solicitadas:\s*2/i)).toBeVisible();

    // 11. Logout e bloqueio após logout
    await clickNav('Sair');
    await expect(page.getByRole('heading', { name: 'Acesso Administrativo' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Acesso Administrativo' })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
