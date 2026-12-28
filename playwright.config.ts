import { defineConfig } from '@playwright/test';
import { freemem } from 'node:os';

// Each browser takes about 700 MB. On a busy computer one is enough.
const room = Math.max(1, Math.min(4, Math.floor((freemem() / 1e9 - 2) / 0.8)));

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  workers: room,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5402', reducedMotion: 'no-preference' },
  webServer: { command: 'npm run preview', port: 5402, reuseExistingServer: true },
});
