import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  // On GitHub Actions: annotations in the run + an HTML report uploaded when a test fails.
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list']],
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:5174',
    // Locally: the installed Google Chrome (no download). In CI: Playwright's Chromium (`npx playwright install`).
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    viewport: { width: 1200, height: 620 }, // ≥1100 px: the parts list is shown as a sidebar
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: 'npx vite --port 5174 --strictPort --bypass-lock',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
  },
});
