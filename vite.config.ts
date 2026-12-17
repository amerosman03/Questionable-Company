import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
 plugins:[react()],
 base:process.env.PAGES_BASE || './',
 server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/private/**','**/*.pdf','**/*private_questions*.json']}}
})
