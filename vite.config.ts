import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (key && !key.startsWith('sb_publishable_')) {
    throw Error('Use only the public sb_publishable_ key from Supabase.')
  }
  if (env.VITE_SUPABASE_URL) {
    const url = new URL(env.VITE_SUPABASE_URL)
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/' ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)))
    )
      throw Error('Enter the HTTPS Supabase project URL or a local Supabase address.')
  }
  return {
    plugins: [react()],
    base: process.env.PAGES_BASE || './',
    server: {
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem}',
          '**/.git/**',
          '**/supabase/.temp/**',
          '**/private/**',
          '**/*.pdf',
          '**/*private_questions*.json',
        ],
      },
    },
  }
})
