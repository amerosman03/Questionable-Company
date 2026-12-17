// Refuse unexpected files in public/ or the Pages artifact before deployment.
import { readFileSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const shipped = new Set([
  '.svg',
  '.png',
  '.webp',
  '.html',
  '.webmanifest',
  '.css',
  '.js',
  '.woff2',
  '.woff',
])
const privateName =
  /(^|\/)(private|\.env(?!\.example$)|\.temp)(\/|$|\.)|\.pdf$|private_questions|stock.*\.json$/i
const privateData =
  /"(?:source_author|source_number|follow_up_text)"\s*:|sb_secret_[\w-]{10,}|\beyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{10,}/
function scan(path) {
  assert(!privateName.test(path), 'Private path detected in ' + path)
  const data = readFileSync(path)
  assert(!privateData.test(data.toString('utf8')), 'Possible restricted material in ' + path)
}
if (process.argv.includes('--tracked')) {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  for (const path of paths) scan(path)
}
for (const dir of ['public', 'dist']) {
  for (const path of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory()) continue
    assert(
      path.isFile() && (path.name === 'notices.txt' || shipped.has(extname(path.name))),
      'Unexpected public file ' + path.name,
    )
    scan(join(path.parentPath, path.name))
  }
}
const page = readFileSync('dist/index.html', 'utf8')
for (const [, path] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
  const base = process.env.PAGES_BASE || './'
  assert(path.startsWith(base), 'Unexpected base path ' + path)
  assert(readFileSync(join('dist', path.slice(base.length))).length > 0, 'Missing asset ' + path)
}
console.log('Public files, index paths and distribution checks passed.')
