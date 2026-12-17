import { categories, lengths, shuffle, type Event, type Random, type Length } from './config.ts'

import type { ExtraSpace } from './content.ts'
export type Tile = {
  extra?: ExtraSpace
  id: string
  index: number
  fork?: number
  side?: number
  event: Event
  category: string
  eye: boolean
}
export type Route = { pos: number; routes: Record<number, number> }
export type Secrets = Partial<Record<string, 'mirrors' | 'hidden'>>
export function generate(
  length: Length,
  rng: Random,
  pool = categories,
  features: ExtraSpace[] = [],
) {
  const spec = lengths[length]
  const forks = Array.from(
    { length: spec.fork },
    (_, i) => Math.round(((i + 1) * spec.finish) / (spec.fork + 1)) + Math.floor(rng() * 5) - 2,
  )
  const tiles: Tile[] = []
  let bag: string[] = []
  for (let index = 0; index <= spec.finish; index++) {
    const fork = forks.find((f) => index > f && index <= f + 2)
    const event =
      index === 0
        ? 'start'
        : index === spec.finish
          ? 'finish'
          : forks.includes(index)
            ? 'fork'
            : 'ordinary'
    for (let side = 0; side < (fork ? 2 : 1); side++) {
      if (!bag.length) bag = shuffle(pool, rng)
      tiles.push({
        id: fork ? index + '-' + side : String(index),
        index,
        fork,
        side: fork ? side : undefined,
        event,
        category: bag.pop()!,
        eye: false,
      })
    }
  }
  const free = shuffle(
    tiles.filter((t) => t.event === 'ordinary'),
    rng,
  )
  const take = () => {
    const tile = free.pop()
    if (!tile) throw Error('Board allocation overflow')
    return tile
  }
  for (const key of ['hall', 'trap', 'altar', 'dispute'] as const)
    for (let i = 0; i < spec[key]; i++) take().event = key
  for (let i = 0; i < spec.eye; i++) take().eye = true
  for (const feature of features) {
    const tile = take()
    tile.extra = feature
    tile.event = feature.choices ? 'dispute' : 'ordinary'
    tile.category = feature.name
  }
  const hidden: Secrets = {}
  for (const key of ['hidden', 'mirrors'] as const)
    for (let i = 0; i < spec[key]; i++) hidden[take().id] = key
  if (
    tiles.filter((t) => t.event === 'fork').length !== spec.fork ||
    tiles.length !== spec.finish + 1 + spec.fork * 2
  )
    throw Error('Invalid fork placement')
  return { tiles, hidden }
}
export function tileAt(tiles: Tile[], p: Route, index = p.pos) {
  return tiles.find((t) => t.index === index && (!t.fork || t.side === (p.routes[t.fork] ?? 0)))!
}
