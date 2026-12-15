import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { basePath } from './config.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const address = 'http://127.0.0.1:4173';
process.env.PLAYWRIGHT_BROWSERS_PATH ??= fileURLToPath(new URL('../.spec-torque/browsers', import.meta.url));

export default defineConfig({
  testDir: '.',
  testMatch: 'site.spec.ts',
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  use: {
    baseURL: address,
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.SITE_CHROMIUM_PATH },
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  projects: [320, 375, 768, 1440].map(width => ({
    name: 'chromium-' + width,
    use: { viewport: { width, height: 900 } },
  })),
  webServer: {
    cwd: root,
    command: 'npm run site:preview -- --port 4173',
    url: address + basePath,
    reuseExistingServer: false,
  },
});
