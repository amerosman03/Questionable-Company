// Bundle the local game into a single file for a device without a web server.
// The Pages build and any configured Supabase environment are independent.
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const result = await build({
  configFile: false,
  envDir: false,
  envPrefix: 'QC_DEMO_BUILD_',
  plugins: [react()],
  base: './',
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    __QC_ART__: 'globalThis.QC_ART',
  },
  build: {
    write: false,
    copyPublicDir: false,
    cssCodeSplit: false,
    assetsInlineLimit: Infinity,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const chunks = result.output.filter((file) => file.type === 'chunk')
assert.equal(chunks.length, 1)
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script')
const artwork = {}
for (const name of readdirSync('public/art')) {
  if (!/^[a-z0-9-]+\.webp$/.test(name)) continue
  artwork[name.slice(0, -5)] =
    'data:image/webp;base64,' + readFileSync('public/art/' + name).toString('base64')
}
const css = result.output
  .find((file) => file.fileName.endsWith('.css'))
  .source.replace(/url\(["']?(?:\.\.\/|\.\/|\/)*art\/([a-z0-9-]+)\.webp["']?\)/g, (_, name) => {
    assert(artwork[name])
    return 'var(--qc-' + name + ')'
  })
assert(!css.includes('art/'))
const notices = readFileSync('public/notices.txt', 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title>Questionable Company · Offline demo</title>
<style>${css}</style></head><body style="margin:0;background:#091e1c"><div id="root"></div>
<template id="third-party-notices"><pre>${notices}</pre></template>
<script>globalThis.QC_ART=${JSON.stringify(artwork)};
for(const [name,url] of Object.entries(globalThis.QC_ART)) document.documentElement.style.setProperty('--qc-'+name,'url('+url+')')</script>
<script type="module">${js}</script></body></html>`
assert(!/sb_(publishable|secret)_|"(source_author|follow_up_text)"\s*:/i.test(page))
mkdirSync('portable', { recursive: true })
const out = 'portable/Questionable-Company-demo.html'
writeFileSync(out, page)
console.log('Wrote ' + out)
