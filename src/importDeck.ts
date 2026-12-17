import type { Pack, Question } from '../supabase/functions/_shared/content'
import { categories, events } from '../supabase/functions/_shared/config'

// Editorial tags only. No excerpts or derived question text are shipped.
const tags = [
  '2m 3l 7i 4m 1i 2i 4l 6l 0m 4m',
  '1i 7m 5l 2m 5l 1m 7i 3l 2i 0i',
  '2m 1m 2i 5m 0m 1i 4i 5l 5i 0m',
  '7i 7i 5m 6l 0m 3m 5i 6l 2l 2i',
  '3m 2i 5m 0i 7i 6l 3l 6l 1m 7i',
  '5m 4l 6l 3i 2m 1i 2i 6m 1i 7i',
  '6m 1l 3m 2i 5l 4m 0i 4m 2m 5m',
  '0m 6l 1i 4l 7i 1i 5l 7i 0m 7i',
  '1i 5m 0m 3i 5l 7i 3m 1i 5m 1m',
  '6l 5m 1i 0m 7i 0m 5m 7i 1m 4m',
  '0m 2m 5l 2i 1m 5l 7m 6l 5m 1m',
  '2i 6l 3l 7i 3m 2i 7i 5i 1i 0l',
  '3m 2i 5l 2m 3i 1i 5i 6l 4i 2i',
  '5m 6m 2i 7i 4m 1i 5m 2i 6l 7i',
  '0m 4m 6l 1m 2i 7i 5m 1m 1i 3m',
  '2m 2m 7i 1m 0i 2m 3m 2i 2i 2i',
  '6m 0l 1i 0i 5l 3i 0m 5m 5l 1m',
  '3i 2i 1m 2m 3m 5l 2i 1i 6l 0i',
  '4m 5m 7i 5l 5m 2m 1m 5l 2m 4m',
  '4m 2m 3m 6l 7i 2m 5i 4i 0m 5l',
  '1m 1i 5i 1m 1i 0l 2m 1i 3l 3i',
  '0i 3m 5m 5m 3m 4m 2m',
]
  .join(' ')
  .split(' ')
const clean = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/ +([,.?!])/g, '$1')
    .replace(/([^?.!”"])$/, '$1?')
type Raw = {
  id: string
  source_number: number
  text: string
  follow_up_id: string | null
  follow_up_text: string | null
}
export function importDeck(raw: {
  pack_id: string
  questions: Raw[]
  source_author: string
  title: string
}): Pack {
  if (
    raw?.pack_id !== 'stock_private_v1' ||
    typeof raw.source_author !== 'string' ||
    !/^Gregory Stock\b/i.test(raw.source_author.trim()) ||
    typeof raw.title !== 'string' ||
    !raw.title.trim() ||
    !Array.isArray(raw.questions) ||
    raw.questions.length !== 217 ||
    new Set(raw.questions.map((q) => q.id)).size !== 217
  )
    throw Error('Expected the private editorial JSON with 217 records.')
  const questions = raw.questions.map((q): Question => {
    const n = q.source_number,
      tag = tags[n - 1]
    if (
      !tag ||
      !Number.isInteger(n) ||
      q.id !== 'STOCK-' + String(n).padStart(3, '0') ||
      typeof q.text !== 'string' ||
      !q.text.trim()
    )
      throw Error('Invalid record ' + n)
    if (
      (q.follow_up_id != null || q.follow_up_text != null) &&
      (q.follow_up_id !== q.id + '-F' ||
        typeof q.follow_up_text !== 'string' ||
        !q.follow_up_text.trim())
    )
      throw Error('Invalid follow-up link ' + n)
    const binary = [1, 9, 16, 22, 26, 55, 71, 114, 140, 163, 176, 179, 180, 182, 206, 207].includes(
      n,
    )
    const discuss = [1, 9, 16, 22, 26, 114, 140, 163, 180].includes(n)
    const followups = q.follow_up_text
      ? clean(q.follow_up_text)
          .replace(/\? (?=[A-Z])/g, '?\n')
          .split('\n')
      : []
    return {
      id: q.id,
      sourceNumber: n,
      source: raw.source_author,
      packId: raw.pack_id,
      text: clean(q.text),
      category: categories[+tag[0]],
      intensity: ({ l: 'light', m: 'medium', i: 'intense' } as Record<string, string>)[tag[1]],
      kind: binary ? 'choice' : 'open',
      choices: binary ? ['Yes', 'No'] : [],
      brutal: false,
      followups,
      followUpId: q.follow_up_id ?? undefined,
      eligible_events: [
        events.ordinary,
        ...(binary ? [events.eye, events.cross] : []),
        ...(discuss ? [events.mirrors, events.dispute] : []),
        ...(followups.length ? [events.hidden] : []),
      ],
    }
  })
  if (questions.filter((q) => q.followups.length && q.followUpId).length !== 50)
    throw Error('Missing follow-up links')
  return {
    id: raw.pack_id,
    name: raw.title,
    description: 'Private · Mature themes · Local demo only',
    version: '1.0.0',
    questions,
  }
}
