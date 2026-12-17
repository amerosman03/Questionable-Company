import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'tests',testMatch:'*.spec.ts',timeout:120000,
 use:{baseURL:'http://127.0.0.1:4173',launchOptions:{executablePath:process.env.CHROMIUM_PATH},viewport:{width:390,height:844}},
 webServer:process.env.QC_LOCAL_URL?undefined:{command:'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',port:4173}
})
