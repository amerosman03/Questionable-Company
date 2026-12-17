import starter from './content/starter.json' with { type: 'json' }
import extra from './content/expedition.json' with { type: 'json' }
import campfire from './content/campfire.json' with { type: 'json' }
import type { Effect, Game } from './model.ts'
import { explorers, events, type Event, pick, type Random } from './config.ts'

export type Question = {
  id: string
  packId: string
  source: string
  sourceNumber?: number
  followUpId?: string
  text: string
  category: string
  secondary?: string[]
  intensity: string
  kind: string
  choices: string[]
  brutal: boolean
  followups: string[]
  eligible_events: string[]
}
export type ExtraSpace = { name: string; question: string; choices?: string[] }
export type Mechanic = (game: Readonly<Game>, rng: Random) => Effect[]
export type ExtraTrap = { name: string; description: string; resolve: Mechanic }
export type ExtraHero = {
  id: number
  name: string
  origin: string
  personality: string
  art: string
}
export type Pack = {
  id: string
  name: string
  description: string
  version: string
  questions: Question[]
  categories?: string[]
  characters?: ExtraHero[]
  environment?: string
  traps?: ExtraTrap[]
  events?: ExtraSpace[]
  settings?: Record<string, boolean>
}
function load(data: typeof starter): Question[] {
  return data.questions.map((q) => ({ ...q, source: data.source, packId: data.pack_id }))
}
export const base: Pack = {
  id: starter.pack_id,
  name: 'The Expedition',
  description: 'Core question deck',
  version: '1.0.0',
  questions: [...load(starter), ...load(extra)],
}
export const expansions: Pack[] = [
  {
    id: campfire.pack_id,
    name: campfire.title,
    description: campfire.notes,
    version: '1.0.0',
    questions: load(campfire),
  },
]
// Keep previous revisions registered while rooms still reference them.
export const retired: Pack[] = []
export const heroCatalog = () => [
  ...explorers.map(([name, origin, personality], id) => ({
    id,
    name,
    origin,
    personality,
    pack: '',
    art: '',
  })),
  ...expansions.flatMap((p) => (p.characters ?? []).map((c) => ({ ...c, pack: p.id }))),
]
export const heroInfo = (id: number) => heroCatalog().find((h) => h.id === id)!
export function draw(
  packs: Pack[],
  event: Event,
  category: string,
  zone: number,
  brutal: boolean,
  history: string[],
  rng: Random,
) {
  const eligible = packs
    .flatMap((p) => p.questions)
    .filter((q) => (brutal || !q.brutal) && q.eligible_events.includes(events[event]))
  const same = eligible.filter((q) => q.category === category)
  // A wildcard can range across the deck, especially after its own prompts run out.
  const categorized = event === 'eye' || event === 'ordinary'
  const wildcard =
    categorized &&
    category === 'Anything Goes' &&
    (!same.some((q) => !history.includes(q.id)) || rng() < 0.3)
  const pool = categorized && same.length && !wildcard ? same : eligible
  if (!pool.length) throw Error('Missing question pool')
  // Prefer unseen prompts in this category, then the least recently used third.
  const fresh = pool.filter((q) => !history.includes(q.id))
  const available = fresh.length
    ? fresh
    : pool
        .sort((a, b) => history.indexOf(a.id) - history.indexOf(b.id))
        .slice(0, Math.ceil(pool.length / 3))
  const isBrutal =
    event === 'altar' && brutal && rng() < eligible.filter((q) => q.brutal).length / eligible.length
  const filtered = available.filter((q) => q.brutal === isBrutal)
  const candidates = filtered.length ? filtered : available
  const level = ['light', 'medium', 'intense', 'intense'][zone]
  const matching = candidates.filter((q) => q.intensity === level)
  const q = pick(matching.length && rng() < 0.85 ? matching : candidates, rng)
  const index = history.indexOf(q.id)
  if (index >= 0) history.splice(index, 1)
  history.push(q.id)
  return q
}
