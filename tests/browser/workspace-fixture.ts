import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { startServer } from '../../src/node/server.js';

export const test = base.extend<{ workspace: { root: string; url: string }; providerConnections: boolean }>({
  providerConnections: [false, { option: true }],
  workspace: async ({ providerConnections }, use) => {
    const root = await mkdtemp(join(tmpdir(), 'spectorque-browser-'));
    try {
      const cli = process.env.SPECTORQUE_INSTALLED_CLI;
      if (cli) {
        const child = spawn(process.execPath, [cli, 'serve', '--root', root, '--port', '0', ...(providerConnections ? [] : ['--embedded'])], { cwd: root });
        const closed = once(child, 'close');
        const output = createInterface({ input: child.stdout });
        let stderr = '';
        child.stderr.on('data', chunk => { stderr += String(chunk); });
        try {
          let url: string | undefined;
          for await (const line of output) {
            url = /^SpecTorque workbench: (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)?.[1];
            if (url) break;
          }
          if (!url) throw new Error(`Installed workbench did not start: ${stderr}`);
          await use({ root, url });
        } finally {
          output.close();
          child.kill();
          await closed;
        }
      } else {
        const { server, url } = await startServer(root, 0, {}, { providerConnections });
        try { await use({ root, url }); }
        finally {
          await new Promise<void>((done, reject) => {
            server.close(e => e ? reject(e) : done());
            server.closeAllConnections();
          });
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
});

export const noOverflow = (page: Page) => expect.poll(() =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

/** The space left under the footer, in pixels: 0 when it sits at the bottom of the window or of a longer page. */
export const belowFooter = (page: Page) => page.evaluate(() => Math.max(window.innerHeight, document.documentElement.scrollHeight)
  - Math.round(document.querySelector('footer')!.getBoundingClientRect().bottom + window.scrollY));

/** Moves focus with the keyboard only; fails when the target cannot be reached that way. */
export async function tabTo(page: Page, target: Locator, browserName: string, back = false) {
  // WebKit on macOS uses Option+Tab for full keyboard access.
  const key = (back ? 'Shift+' : '') + (browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate(node => node === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target, 'reachable with the keyboard').toBeFocused();
}
