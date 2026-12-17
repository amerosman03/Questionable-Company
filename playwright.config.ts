import { defineConfig } from '@playwright/test'
const webkit = process.env.QC_BROWSER === 'webkit'
const base = process.env.PAGES_BASE ?? '/'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 120000,
  use: {
    baseURL: 'http://127.0.0.1:4173' + base,
    browserName: webkit ? 'webkit' : 'chromium',
    launchOptions: { executablePath: webkit ? undefined : process.env.CHROMIUM_PATH },
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  },
  // This server only reads a finished build. Ignore obsolete locks left by a prior test worker.
  webServer: process.env.QC_LOCAL_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
        url: 'http://127.0.0.1:4173' + base,
      },
})
