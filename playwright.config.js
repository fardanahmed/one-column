import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { ...devices['Desktop Chrome'], channel: process.env.PLAYWRIGHT_CHANNEL, baseURL: 'http://localhost:4173' },
  webServer: { command: 'npx http-server dist -c-1 -s -p 4173', port: 4173, reuseExistingServer: !process.env.CI },
});
