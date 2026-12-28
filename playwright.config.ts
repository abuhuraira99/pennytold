import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5402', reducedMotion: 'no-preference' },
  webServer: { command: 'npm run preview', port: 5402, reuseExistingServer: true },
});
