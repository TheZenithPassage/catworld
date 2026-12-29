import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { origin, qaRoot } from './layout-fixtures.mjs';

export default defineConfig({
  testMatch: 'design-qa.spec.mjs',
  outputDir: fileURLToPath(new URL('tmp/design-qa/results', qaRoot)),
  reporter: [
    ['list'],
    [
      'html',
      { open: 'never', outputFolder: fileURLToPath(new URL('tmp/design-qa/report', qaRoot)) },
    ],
  ],
  use: {
    baseURL: origin,
    channel: process.env.CATWORLD_LAYOUT_BROWSER === 'chrome' ? 'chrome' : undefined,
    serviceWorkers: 'block',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    viewport: { width: 1366, height: 768 },
    trace: 'retain-on-failure',
    video: process.env.CATWORLD_QA_VIDEO === '1' ? 'on' : 'off',
  },
});
