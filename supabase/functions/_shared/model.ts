import type { Event, Length, inventory } from './config.ts'
import type { Route, Secrets, Tile } from './board.ts'

export type Identity = { id: string; name: string; hero: number }
export type Player = Identity &
  Route & {
    online: boolean
    ready: boolean
    items: typeof inventory
    cursed: boolean
  }
export type Settings = {
  length: Length
  brutal: boolean
  packs: string[]
  extras?: Record<string, boolean>
}
export type Phase =
  | 'lobby'
  | 'roll'
  | 'reroll'
  | 'sabotage'
  | 'defend'
  | 'fork'
  | 'predict'
  | 'answer'
  | 'vote'
  | 'forecast'
  | 'debate'
  | 'revote'
  | 'chain'
  | 'talk'
  | 'trap'
  | 'target'
  | 'shield'
  | 'result'
  | 'won'
export type Ballot = Record<string, number | null>
export type Effect = {
  id: string
  delta: number
  swap?: string
  curse?: boolean
  blocked?: boolean
}
export type Encounter = {
  kind: Event
  title: string
  question?: string
  choices?: string[]
  target?: string
  votes?: Ballot
  second?: Ballot
  tally?: number[]
  correct?: string[]
  answer?: number | null
  trap?: number
  extraTrap?: [string, string]
  bonus?: number
  layers?: string[]
  more?: boolean
  brutal?: boolean
  summary?: string
}
export type Game = {
  code: string
  host: string
  // In Party Mode the host is a display, never an explorer.
  party?: boolean
  displayOnline?: boolean
  decisions?: number
  players: Player[]
  settings: Settings
  rules: string
  versions: Record<string, string>
  phase: Phase
  step: number
  turn: number
  active: string
  deadline: number
  waiting: string[]
  bonusForks?: Record<string, number>
  environment?: string
  tiles: Tile[]
  finish: number
  log: string[]
  roll?: number
  remaining: number
  capped?: boolean
  attacker?: string
  sabotageBlocked?: boolean
  event?: Encounter
  effects: Effect[]
  winner?: string
  spin?: number
  prize?: number
}
// Never serialize Room to a browser. Only the game projection is public to members.
export type Room = {
  game: Game
  hidden: Secrets
  history: string[]
  pausedAt?: number
  seen: Record<string, number>
  actions: string[]
  votes: Ballot
  first: Ballot
  followups: string[]
  demo: boolean
}
export type Command =
  | 'profile'
  | 'settings'
  | 'start'
  | 'ready'
  | 'remove'
  | 'roll'
  | 'keep'
  | 'reroll'
  | 'sabotage'
  | 'pass'
  | 'shield'
  | 'decline'
  | 'route'
  | 'choose'
  | 'next'
  | 'end'
  | 'trigger'
  | 'spin'
  | 'prize'
  | 'again'
  | 'lobby'
export type Action = { id: string; step: number; type: Command; value?: unknown }
export const penalties = (g: Game, id: string) =>
  g.effects.flatMap((effect, index) =>
    effect.id === id && (effect.delta < 0 || effect.curse) && !effect.blocked ? [index] : [],
  )
export const active = (g: Game) => g.players.find((p) => p.id === g.active)!
export const canShield = (p: Player, finish: number) => p.items.shield > 0 && finish - p.pos > 6
export const byId = (g: Game, id: string) => g.players.find((p) => p.id === id)!
export const privatePhases: Phase[] = ['predict', 'answer', 'vote', 'revote', 'forecast']
