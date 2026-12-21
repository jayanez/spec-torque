import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../src/node/server.js';

for (const language of ['en', 'es'] as const) {
  test(`${language} selects a source, connects explicitly, reads and discards late results`, async ({ page }) => {
    const root = await mkdtemp(join(tmpdir(), 'spectorque-read-browser-'));
    const { server, url } = await startServer(root, 0, {}, { providerConnections: true });
    const es = language === 'es';
    const calls: string[] = [];
    let secondRead = false;
    let releaseRead!: () => void;
    const waitForSwitch = new Promise<void>(resolve => { releaseRead = resolve; });
    const fixture = JSON.parse(await readFile(`fixtures/lifecycle/github-projects-${language}.json`, 'utf8'));
    const connectionId = 'c'.repeat(64);
    try {
      await page.route('**/api/lifecycle/*', async route => {
        const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
        calls.push(path);
        if (path === 'connect') {
          expect(route.request().postDataJSON()).toEqual({
            provider: 'github-projects', language, tenant: 'sample-owner', project: '7', token: 'fixture-only-test-secret',
          });
          return route.fulfill({ json: { connectionId, expiresAt: new Date(Date.now() + 60_000).toISOString(),
            account: 'fixture-viewer', scope: 'sample-owner#7' } });
        }
        expect(route.request().postDataJSON()).toEqual({ connectionId });
        if (path === 'read') {
          if (secondRead) await waitForSwitch;
          secondRead = true;
          return route.fulfill({ json: { connectionId, snapshot: fixture } });
        }
        return route.fulfill({ json: { disconnected: true } });
      });
      await page.goto(url + '?lang=' + language);
      const selector = page.getByRole('combobox', { name: es ? 'Fuente de specs' : 'Spec source', exact: true });
      await expect(selector).toHaveValue('repository');
      await selector.selectOption('github-projects');
      await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
      expect(calls).toEqual([]);

      await page.getByLabel(es ? 'Propietario del proyecto personal' : 'Personal Project owner').fill('sample-owner');
      await page.getByLabel(es ? 'Número del proyecto personal' : 'Personal Project number').fill('7');
      const token = page.getByLabel(es ? 'Token de acceso' : 'Access token', { exact: true });
      await token.fill('fixture-only-test-secret');
      await token.press('Enter');
      await expect(page.getByText(/fixture-viewer/)).toBeVisible();
      await expect(token).toHaveValue('');
      expect(calls).toEqual(['connect']);

      await page.getByRole('button', { name: es ? 'Leer elementos' : 'Read items' }).click();
      const evidence = page.locator('.provider-connection pre');
      await expect(evidence).toContainText('github-projects');
      await expect(evidence).toContainText(fixture.revision.value);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole('button', { name: es ? 'Actualizar elementos' : 'Refresh items' }).click();
      await expect.poll(() => calls).toEqual(['connect', 'read', 'read']);
      await selector.selectOption('jira-cloud');
      releaseRead();
      await expect.poll(() => calls).toEqual(['connect', 'read', 'read', 'disconnect']);
      await expect(page.getByRole('heading', { name: 'Jira Cloud' })).toBeVisible();
      await expect(page.locator('.provider-connection pre')).toHaveCount(0);
      await selector.selectOption('azure-devops');
      await expect(page.getByLabel(es ? 'Ruta de área exacta' : 'Exact Area Path')).toBeVisible();
      await selector.selectOption('repository');
      await expect(page.getByRole('button', { name: es ? 'Recargar proyecto local' : 'Reload local workspace' })).toBeVisible();
      await selector.selectOption('snapshot');
      await expect(page.locator('details.lifecycle-snapshot')).toBeVisible();
    } finally {
      releaseRead();
      await new Promise<void>((done, reject) => {
        server.close(error => error ? reject(error) : done());
        server.closeAllConnections();
      });
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('the source selector groups the local reload and public GitHub search without duplicate controls', async ({ page }) => {
  const { server, url } = await startServer(process.cwd(), 0, {}, { providerConnections: true });
  const calls: string[] = [];
  try {
    await page.route('**/api/github', route => {
      calls.push(route.request().postDataJSON().source);
      return route.fulfill({ json: { name: 'Imported fixture', artifacts: [] } });
    });
    await page.goto(url);
    const bar = page.locator('.source-bar');
    const selector = bar.getByRole('combobox', { name: 'Spec source', exact: true });
    await expect(bar.getByRole('button', { name: 'Reload local workspace' })).toBeVisible();
    await expect(page.locator('.source-panel').getByRole('button', { name: 'Reload local workspace' })).toHaveCount(0);
    await selector.selectOption('public-github');
    await expect(bar.getByRole('button', { name: 'Reload local workspace' })).toHaveCount(0);
    const repository = bar.getByRole('textbox', { name: 'Public GitHub repository or folder' });
    await repository.fill('fixture-owner/fixture-repo');
    expect(calls).toEqual([]);
    await repository.press('Enter');
    await expect.poll(() => calls).toEqual(['fixture-owner/fixture-repo']);
    await selector.selectOption('github-projects');
    await expect(repository).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
  } finally {
    await new Promise<void>((done, reject) => {
      server.close(error => error ? reject(error) : done());
      server.closeAllConnections();
    });
  }
});
