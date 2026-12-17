import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { importDeck } from '../src/importDeck'
const deck = importDeck(JSON.parse(readFileSync(process.argv[2], 'utf8')))
mkdirSync('private', { recursive: true, mode: 0o700 })
writeFileSync('private/stock.tagged.json', JSON.stringify(deck, null, 2), {
  flag: 'wx',
  mode: 0o600,
})
console.log(deck.questions.length, 'private cards tagged. For local editorial review only.')
