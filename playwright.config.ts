import { defineConfig, devices } from '@playwright/test'
const webkit = process.env.QC_BROWSER === 'webkit'
const base = process.env.PAGES_BASE ?? '/'
const deployed = process.env.QC_DEPLOYED_URL
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 240000,
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : 'list',
  use: {
    // Cold WebKit runners may spend several seconds decoding the illustrated menu.
    actionTimeout: 20000,
    baseURL: deployed || 'http://127.0.0.1:4173' + base,
    browserName: webkit ? 'webkit' : 'chromium',
    launchOptions: { executablePath: webkit ? undefined : process.env.CHROMIUM_PATH },
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    ...(deployed && webkit ? devices['iPhone 13'] : {}),
  },
  // This server only reads a finished build. Ignore obsolete locks left by a prior test worker.
  webServer:
    process.env.QC_LOCAL_URL || deployed
      ? undefined
      : {
          command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
          url: 'http://127.0.0.1:4173' + base,
        },
})
