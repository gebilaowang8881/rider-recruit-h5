import { defineConfig, devices } from '@playwright/test';

/**
 * 使用系统已装浏览器执行 E2E，避免额外下载浏览器内核：
 *  - 优先使用本机 Microsoft Edge（channel: 'msedge'）
 *  - 若本机有 Chrome，可改为 channel: 'chrome'
 *  - 若想用 Playwright 自带内核：npx playwright install chromium 后删掉 channel
 */
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'msedge',
    trace: 'off',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'mobile-edge',
      use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 } }
    }
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 120_000
  }
});
