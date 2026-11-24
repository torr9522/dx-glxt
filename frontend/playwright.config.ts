import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:8765',
    headless: true,
    browserName: 'chromium',
    launchOptions: { executablePath: '/usr/bin/chromium' },
  },
  reporter: [['list'], ['junit', { outputFile: process.env.JUNIT_OUTPUT || '../evidence/raw/frontend-e2e.xml' }]],
})
