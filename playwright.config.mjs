// End-to-end tests of the real Electron app (HANDOFF Part 11.1). `npm run e2e` builds first; each test starts the
// built app with an empty profile in a temp folder and a temp novel, never the author's folders.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: '**/*.e2e.mjs',
  globalSetup: './test/ownTemp.mjs',
  timeout: 60000,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
});
