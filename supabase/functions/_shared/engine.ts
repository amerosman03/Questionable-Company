import {
  categories,
  events,
  inventory,
  lengths,
  pick,
  prizes,
  random,
  ruleset,
  seconds,
  shuffle,
  traps,
  zone,
  type Event,
  type Random,
} from './config.ts'
import { generate, tileAt } from './board.ts'
import { base, draw, expansions, heroCatalog, retired, type Pack } from './content.ts'
import {
  active,
  byId,
  canShield,
  penalties,
  privatePhases,
  type Action,
  type Ballot,
  type Effect,
  type Game,
  type Identity,
  type Phase,
  type Player,
  type Room,
  type Settings,
} from './model.ts'

function check(ok: unknown, message = 'Action unavailable'): asserts ok {
  if (!ok) throw Error(message)
}
function member(g: Game, id: string) {
  const p = byId(g, id)
  check(p, 'Room unavailable')
  return p
}
export function view(room: Room, id: string): Game {
  if (!isDisplay(room.game, id)) member(room.game, id)
  const g = structuredClone(room.game)
  // Hide even indirect information about a spent prediction token until reveal.
  if (g.phase === 'predict' || g.phase === 'answer') {
    for (const p of g.players) if (p.id !== id && room.votes[p.id] != null) p.items.eye++
  }
  return g
}
function log(g: Game, line: string) {
  g.log = [line, ...g.log].slice(0, 18)
}
function reset(p: Identity): Player {
  return {
    id: p.id,
    name: p.name,
    hero: p.hero,
    items: { ...inventory },
    pos: 0,
    routes: {},
    ready: false,
    online: true,
    cursed: false,
  }
}
function profile(g: Game, id: string, name: string, hero: number) {
  check(
    typeof name === 'string' &&
      name.trim().length > 0 &&
      name.trim().length <= 20 &&
      !/[\x00-\x1f\u202A-\u202E]/.test(name),
    'Use a name of 1–20 characters',
  )
  check(
    Number.isInteger(hero) &&
      heroCatalog().some((h) => h.id === hero && (!h.pack || g.settings.packs.includes(h.pack))),
    'Choose an explorer',
  )
  check(!g.players.some((p) => p.id !== id && p.hero === hero), 'Explorer already taken')
  check(
    !g.players.some((p) => p.id !== id && p.name.toLowerCase() === name.trim().toLowerCase()),
    'Name already taken',
  )
  return { name: name.trim(), hero }
}
export function isDisplay(g: Game, id: string) {
  return g.party === true && g.host === id
}
export function createRoom(
  code: string,
  player: Identity | string,
  now: number,
  demo = false,
): Room {
  const game: Game = {
    code,
    host: typeof player === 'string' ? player : player.id,
    players: [],
    settings: { length: 'Standard', brutal: true, packs: [] },
    rules: ruleset,
    versions: { [base.id]: base.version },
    phase: 'lobby',
    step: 0,
    turn: 0,
    active: '',
    deadline: 0,
    waiting: [],
    tiles: [],
    finish: 0,
    log: [],
    remaining: 0,
    effects: [],
  }
  const room: Room = {
    game,
    hidden: {},
    history: [],
    seen: {},
    actions: [],
    votes: {},
    first: {},
    followups: [],
    demo,
  }
  if (typeof player === 'string') {
    game.party = true
    game.displayOnline = true
    room.seen[player] = now
    return room
  }
  return join(room, player, now)
}
export function join(room: Room, who: Identity, now: number) {
  const r = structuredClone(room),
    g = r.game
  check(!isDisplay(g, who.id), 'The display cannot take a seat. Join from a phone.')
  if (byId(g, who.id)) {
    r.seen[who.id] = now
    byId(g, who.id).online = true
    return r
  }
  check(g.phase === 'lobby' && g.players.length < 6, 'Room unavailable')
  g.players.push(reset({ id: who.id, ...profile(g, who.id, who.name, who.hero) }))
  r.seen[who.id] = now
  return r
}
export function leave(room: Room, id: string) {
  if (isDisplay(room.game, id)) {
    const r = structuredClone(room)
    r.game.players = []
    r.game.host = ''
    r.seen = {}
    return r
  }
  const r = structuredClone(room),
    g = r.game,
    p = member(g, id)
  if (g.phase === 'lobby') {
    g.players = g.players.filter((x) => x.id !== id)
    delete r.seen[id]
  } else {
    p.online = false
    r.seen[id] = 0
  }
  if (g.host === id) g.host = g.players.find((x) => x.online)?.id ?? g.players[0]?.id ?? ''
  return r
}
function die(rng: Random, capped = false) {
  return Math.min(capped ? 3 : 6, 1 + Math.floor(rng() * 6))
}
function live(g: Game) {
  return g.players.filter((p) => p.online)
}
function rivals(g: Game) {
  return live(g).filter((p) => p.id !== g.active)
}
function packs(g: Game, available: Pack[]) {
  const selected = [base, ...available, ...retired].filter(
    (p) => p.version === g.versions[p.id] && (p.id === base.id || g.settings.packs.includes(p.id)),
  )
  check(
    g.rules === ruleset &&
      selected.length === 1 + g.settings.packs.length &&
      selected.every((p) => p.version === g.versions[p.id]),
    'This expedition requires its original rules and packs',
  )
  return selected
}
function phase(r: Room, next: Phase, now: number, players: Player[] = [], duration = 0) {
  const g = r.game
  g.step++
  g.phase = next
  g.waiting = players.map((p) => p.id)
  if (g.party) g.decisions = players.length
  g.deadline = duration ? now + duration * 1000 * (r.demo ? Math.max(3, players.length * 2) : 1) : 0
}
function start(r: Room, now: number, rng: Random, available: Pack[]) {
  const g = r.game
  check(
    g.players.length >= 2 && g.players.every((p) => p.online && p.ready),
    'Everyone must be ready and connected',
  )
  const pool = packs(g, available)
  g.environment = pool.find((p) => p.environment)?.environment
  const { tiles, hidden } = generate(
    g.settings.length,
    rng,
    [...categories, ...pool.flatMap((p) => p.categories ?? [])],
    pool.flatMap((p) => p.events ?? []),
  )
  g.players = shuffle(g.players.map(reset), rng)
  g.tiles = tiles
  r.hidden = hidden
  g.finish = lengths[g.settings.length].finish
  g.turn = 0
  g.log = []
  g.active = ''
  delete g.winner
  delete g.spin
  delete g.prize
  r.history = []
  turn(r, now)
}
function turn(r: Room, now: number) {
  const g = r.game
  const prev = g.players.findIndex((p) => p.id === g.active)
  const next = [...g.players.slice(prev + 1), ...g.players.slice(0, prev + 1)].find((p) => p.online)
  check(next, 'Waiting for explorers')
  g.active = next.id
  g.turn++
  g.effects = []
  g.remaining = 0
  delete g.bonusForks
  delete g.event
  delete g.roll
  delete g.attacker
  delete g.sabotageBlocked
  delete g.capped
  r.votes = {}
  r.first = {}
  r.followups = []
  phase(r, 'roll', now)
  log(g, next.name + ' takes the die.')
}
function sabotage(r: Room, now: number, rng: Random, pool: Pack[]) {
  const g = r.game,
    eligible = rivals(g).filter((p) => p.items.sabotage)
  if (eligible.length) phase(r, 'sabotage', now, eligible, seconds.sabotage)
  else commit(r, now, rng, pool)
}
function commit(r: Room, now: number, rng: Random, pool: Pack[]) {
  const g = r.game,
    p = active(g)
  g.remaining = g.roll!
  if (p.pos + g.remaining > g.finish) {
    g.remaining = 0
    log(g, 'Overshot the treasure. Stay here.')
    phase(r, 'result', now)
    return
  }
  walk(r, now, rng, pool)
}
function walk(r: Room, now: number, rng: Random, pool: Pack[]) {
  const g = r.game,
    p = active(g)
  while (g.remaining > 0) {
    if (tileAt(g.tiles, p).event === 'fork' && p.routes[p.pos] === undefined) {
      phase(r, 'fork', now)
      return
    }
    p.pos++
    g.remaining--
    if (p.pos === g.finish) {
      g.winner = p.id
      phase(r, 'won', now)
      log(g, p.name + ' opened the vault!')
      return
    }
    if (tileAt(g.tiles, p).event === 'fork') delete p.routes[p.pos]
  }
  land(r, now, rng, pool)
}
function land(r: Room, now: number, rng: Random, pool: Pack[]) {
  const g = r.game,
    p = active(g),
    tile = tileAt(g.tiles, p)
  const opponents = rivals(g),
    occupants = opponents.filter((o) => tileAt(g.tiles, o).id === tile.id)
  const kind: Event = occupants.length
    ? 'cross'
    : (r.hidden[tile.id] ?? (tile.eye ? 'eye' : tile.event))
  const e = (g.event = {
    kind,
    title: kind === 'ordinary' ? tile.category : events[kind],
  } as NonNullable<Game['event']>)
  if (tile.extra && kind !== 'cross') {
    e.title = tile.extra.name
    e.question = tile.extra.question
    e.choices = tile.extra.choices ?? []
    log(g, p.name + ' found ' + e.title)
    if (e.choices.length) phase(r, 'vote', now, live(g), seconds.vote)
    else phase(r, 'talk', now)
    return
  }
  log(g, p.name + ' reached ' + p.pos + ' · ' + e.title)
  if (kind === 'fork') {
    phase(r, 'fork', now)
    return
  }
  if (kind === 'trap') {
    const extra = pool.flatMap((pack) => pack.traps ?? [])
    e.trap = Math.floor(rng() * (traps.length + extra.length))
    const custom = extra[e.trap - traps.length]
    if (custom) e.extraTrap = [custom.name, custom.description]
    phase(r, 'trap', now)
    return
  }
  if (kind === 'hidden' || kind === 'mirrors') delete r.hidden[tile.id]
  if (kind === 'altar' || kind === 'cross') {
    const target = pick(kind === 'altar' ? opponents : occupants, rng)
    if (!target) {
      e.summary = 'No rival available.'
      phase(r, 'result', now)
      return
    }
    e.target = target.id
  }
  const q = draw(
    pool,
    kind,
    tile.category,
    zone(p.pos, g.finish),
    g.settings.brutal,
    r.history,
    rng,
  )
  e.question = q.text.replaceAll('{player}', () => (e.target ? byId(g, e.target).name : ''))
  e.brutal = q.brutal
  e.choices = q.choices
  if (kind === 'hidden') {
    r.followups = q.followups.slice()
    e.more = !!r.followups.length
    phase(r, 'chain', now)
  } else if (kind === 'eye') {
    const eligible = opponents.filter((o) => o.items.eye)
    if (eligible.length) phase(r, 'predict', now, eligible, seconds.predict)
    else phase(r, 'answer', now, [p], seconds.answer)
  } else if (['cross', 'hall', 'mirrors', 'dispute'].includes(kind)) {
    phase(r, 'vote', now, kind === 'cross' ? [p, byId(g, e.target!)] : live(g), seconds.vote)
  } else phase(r, 'talk', now)
}
function pending(r: Room, effects: Effect[], now: number) {
  const g = r.game
  g.effects = effects
  const defenders = live(g).filter((p) => penalties(g, p.id).length && canShield(p, g.finish))
  if (defenders.length) phase(r, 'shield', now, defenders, seconds.shield)
  else routeBonuses(r, now)
}
// Choosing a branch for secondary movement never starts another landing event.
function routeBonuses(r: Room, now: number) {
  const g = r.game,
    choices: Record<string, number> = {}
  for (const effect of g.effects) {
    if (effect.blocked || effect.swap || effect.delta <= 0) continue
    const p = byId(g, effect.id)
    const fork = g.tiles.find(
      (t) => t.event === 'fork' && t.index >= p.pos && t.index < p.pos + effect.delta,
    )
    if (!fork || (fork.index === p.pos && p.routes[p.pos] !== undefined)) continue
    if (p.online) choices[p.id] = fork.index
    else p.routes[fork.index] = 0
  }
  if (Object.keys(choices).length) {
    g.bonusForks = choices
    phase(
      r,
      'fork',
      now,
      live(g).filter((p) => p.id in choices),
      seconds.route,
    )
  } else apply(r, now)
}
function apply(r: Room, now: number) {
  const g = r.game
  delete g.bonusForks
  for (const x of g.effects) {
    const p = byId(g, x.id)
    if (x.blocked) {
      log(g, p.name + ' blocked the effect with Immunity.')
      continue
    }
    if (x.curse) {
      p.cursed = true
      log(g, p.name + ' is cursed.')
      continue
    }
    if (x.swap) {
      const other = byId(g, x.swap)
      ;[p.pos, other.pos] = [other.pos, p.pos]
      ;[p.routes, other.routes] = [other.routes, p.routes]
      log(g, p.name + ' swapped places with ' + other.name + '.')
      continue
    }
    const from = p.pos
    p.pos = Math.max(0, Math.min(g.finish - 1, from + x.delta))
    x.delta = p.pos - from
    if (tileAt(g.tiles, p).event === 'fork') delete p.routes[p.pos]
    log(g, p.name + ' moved ' + (x.delta >= 0 ? '+' : '') + x.delta + '.')
  }
  phase(r, 'result', now)
}
function resolveTrap(r: Room, now: number, rng: Random, pool: Pack[], chosen?: Player) {
  const g = r.game,
    e = g.event!,
    p = active(g),
    others = rivals(g),
    i = e.trap!
  if (e.extraTrap) {
    const custom = pool.flatMap((pack) => pack.traps ?? [])[i - traps.length]
    log(g, custom.name)
    pending(r, custom.resolve(g, rng), now)
    return
  }
  const [name, , delta] = traps[i]
  log(g, name)
  const move = (who: Player, amount: number = delta) => ({ id: who.id, delta: amount })
  let effects: Effect[] = []
  if ((i === 3 || i === 5) && others.length && !chosen) {
    phase(r, 'target', now)
    return
  }
  switch (i) {
    case 3:
      if (chosen) effects = [move(chosen)]
      break
    case 4:
      effects = [{ ...move(p), curse: true }]
      break
    case 5:
      if (chosen) {
        const [front, back] = chosen.pos > p.pos ? [chosen, p] : [p, chosen]
        effects = [{ ...move(front, back.pos - front.pos), swap: back.id }]
      }
      break
    case 7: {
      const nearest = shuffle(others, rng).sort(
        (a, b) => Math.abs(a.pos - p.pos) - Math.abs(b.pos - p.pos),
      )[0]
      effects = [move(p)]
      if (nearest) effects.push(move(nearest))
      break
    }
    case 8:
      effects = [move(shuffle([p, ...others], rng).sort((a, b) => b.pos - a.pos)[0])]
      break
    case 9:
      e.bonus = die(rng)
      effects = [move(p, e.bonus)]
      break
    case 10:
      break
    default:
      effects = [move(p)]
  }
  pending(r, effects, now)
}
function tally(g: Game, answers: Ballot) {
  return g.players.map((_, i) => Object.values(answers).filter((x) => x === i).length)
}
function reveal(r: Room, now: number) {
  const g = r.game,
    e = g.event!,
    v = r.votes,
    p = active(g)
  if (g.phase === 'predict') {
    phase(r, 'answer', now, [p], seconds.answer)
    return
  }
  if (e.kind === 'hall' && g.phase === 'vote') {
    r.first = v
    r.votes = {}
    phase(r, 'forecast', now, live(g), seconds.vote)
    return
  }
  if (e.kind === 'eye') {
    e.votes = v
    if (e.answer == null) {
      e.summary = 'Answer passed. Predictions refunded.'
      for (const [id, val] of Object.entries(v)) if (val != null) byId(g, id).items.eye++
      delete e.votes
    } else {
      e.correct = Object.keys(v).filter((id) => v[id] === e.answer)
      pending(
        r,
        Object.entries(v)
          .filter(([, x]) => x != null)
          .map(([id, x]) => ({ id, delta: x === e.answer ? 2 : -1 })),
        now,
      )
      return
    }
  } else if (e.kind === 'cross') {
    const a = v[g.active],
      b = v[e.target!]
    if (a == null || b == null) e.summary = 'Fates uncrossed. No movement.'
    else {
      e.votes = v
      e.summary = a === b ? 'A match! Both advance.' : 'Different choices. Both retreat.'
      pending(
        r,
        [p, byId(g, e.target!)].map((x) => ({ id: x.id, delta: a === b ? 1 : -1 })),
        now,
      )
      return
    }
  } else if (e.kind === 'hall') {
    e.votes = r.first
    e.second = v
    e.tally = tally(g, r.first)
    const best = Math.max(...e.tally)
    e.correct = Object.keys(v).filter(
      (id) => best > 0 && v[id] != null && e.tally![v[id]!] === best,
    )
    pending(
      r,
      e.correct.map((id) => ({ id, delta: 1 })),
      now,
    )
    return
  } else if (e.kind === 'mirrors' && g.phase === 'vote') {
    e.votes = v
    r.votes = {}
    phase(r, 'debate', now)
    return
  } else if (g.phase === 'revote') e.second = v
  else e.votes = v
  phase(r, 'result', now)
}
function respond(
  r: Room,
  id: string,
  value: number | null,
  now: number,
  rng: Random,
  pool: Pack[],
) {
  const g = r.game,
    p = member(g, id)
  check(g.waiting.includes(id))
  g.waiting = g.waiting.filter((x) => x !== id)
  switch (g.phase) {
    case 'fork': {
      const fork = g.bonusForks?.[id]
      check(fork)
      p.routes[fork] = value ?? 0
      log(g, p.name + ' took the ' + (value ? 'right' : 'left') + ' path.')
      if (!g.waiting.length) apply(r, now)
      return
    }
    case 'sabotage':
      if (value !== null) {
        check(p.items.sabotage > 0 && id !== g.active)
        p.items.sabotage--
        g.attacker = id
        log(g, p.name + ' used Sabotage!')
        if (canShield(active(g), g.finish)) phase(r, 'defend', now, [active(g)], seconds.shield)
        else force(r, now, rng, pool)
      } else if (!g.waiting.length) commit(r, now, rng, pool)
      return
    case 'defend':
    case 'shield':
      if (value !== null) {
        check(canShield(p, g.finish))
        p.items.shield--
        if (g.phase === 'defend') {
          if (g.party) g.sabotageBlocked = true
          log(g, 'Immunity stopped Sabotage.')
          commit(r, now, rng, pool)
          return
        }
        check(penalties(g, id).includes(value))
        g.effects[value].blocked = true
      }
      if (g.phase === 'defend') force(r, now, rng, pool)
      else if (!g.waiting.length) routeBonuses(r, now)
      return
    case 'answer':
      g.event!.answer = value
      break
    case 'predict':
      if (value !== null) {
        check(p.items.eye > 0 && id !== g.active)
        p.items.eye--
      }
      r.votes[id] = value
      break
    default:
      check(privatePhases.includes(g.phase))
      r.votes[id] = value
  }
  if (!g.waiting.length) reveal(r, now)
}
function force(r: Room, now: number, rng: Random, pool: Pack[]) {
  const g = r.game
  g.roll = die(rng, g.capped)
  log(g, 'Forced roll · ' + g.roll)
  commit(r, now, rng, pool)
}
// Called by the server on authenticated heartbeats as well as player commands.
// No transition relies on a phone completing an animation.
export function advance(
  room: Room,
  id: string,
  now = Date.now(),
  rng: Random = random,
  available = expansions,
): Room {
  const r = structuredClone(room),
    g = r.game
  if (!isDisplay(g, id)) member(g, id)
  if (r.demo && g.party && !isDisplay(g, id)) member(g, id).online = true
  if (!r.demo) {
    r.seen[id] = now
    for (const p of g.players) p.online = now - r.seen[p.id] < seconds.offline * 1000
    if (g.party) {
      g.displayOnline = now - r.seen[g.host] < seconds.offline * 1000
      if (!g.displayOnline || !live(g).length) {
        if (g.deadline) r.pausedAt ??= now
        return r
      }
      if (r.pausedAt !== undefined) {
        if (g.deadline) g.deadline += now - r.pausedAt
        delete r.pausedAt
      }
    } else if (!byId(g, g.host)?.online) {
      g.host = live(g)[0].id
      log(g, byId(g, g.host).name + ' is now host.')
    }
  }
  if (g.phase === 'lobby' || g.phase === 'won' || (g.party && !live(g).length)) return r
  const pool = packs(g, available)
  const expired = g.deadline > 0 && now >= g.deadline
  if (g.phase === 'reroll' && (expired || !active(g).online)) sabotage(r, now, rng, pool)
  else if (g.waiting.length) {
    const step = g.step
    for (const pid of [...g.waiting]) {
      if (g.step !== step) break
      if (expired || !byId(g, pid).online) respond(r, pid, null, now, rng, pool)
    }
  }
  // An explorer going offline cannot escape a committed roll or an automatic trap.
  // No private votes or opponent selections are invented for the absent explorer.
  if (!active(g).online && g.phase === 'fork' && !g.bonusForks && g.remaining) {
    const p = active(g)
    p.routes[p.pos] = 0
    log(g, p.name + ' took the left path while away.')
    walk(r, now, rng, pool)
  }
  if (!active(g).online && g.phase === 'trap') resolveTrap(r, now, rng, pool)
  if (!active(g).online && !g.waiting.length && !g.winner) {
    log(g, active(g).name + ' disconnected. Turn skipped.')
    turn(r, now)
  }
  if (g.phase === 'target' && !rivals(g).length) {
    g.event!.summary = 'No opponent is connected.'
    phase(r, 'result', now)
  }
  return r
}
export function act(
  room: Room,
  id: string,
  a: Action,
  now = Date.now(),
  rng: Random = random,
  available = expansions,
): Room {
  const r = advance(room, id, now, rng, available),
    g = r.game,
    p = byId(g, id)
  if (isDisplay(g, id)) {
    check(
      (g.phase === 'lobby' && ['start', 'settings', 'remove'].includes(a.type)) ||
        (g.phase === 'won' && ['again', 'lobby'].includes(a.type)),
      'Only controllers can make player decisions',
    )
  } else if (g.party && !g.displayOnline && g.phase !== 'lobby') {
    check(false, 'Waiting for the TV to reconnect')
  }
  check(typeof a.id === 'string' && a.id.length > 0 && a.id.length <= 64)
  const key = id + ':' + a.id
  if (r.actions.includes(key)) return r
  check(a.step === g.step, 'That decision has closed')
  r.actions = [...r.actions.slice(-127), key]
  const isHost = id === g.host,
    isActive = id === g.active
  const v = a.value
  if (g.phase === 'lobby') {
    switch (a.type) {
      case 'profile': {
        const info = v as Identity
        Object.assign(p, profile(g, id, info.name, info.hero))
        p.ready = false
        break
      }
      case 'settings': {
        const s = v as Settings
        check(
          isHost &&
            typeof s.brutal === 'boolean' &&
            typeof s.length === 'string' &&
            Object.hasOwn(lengths, s.length) &&
            Array.isArray(s.packs) &&
            s.packs.length <= available.length &&
            new Set(s.packs).size === s.packs.length,
        )
        g.versions = { [base.id]: base.version }
        for (const pid of s.packs) {
          const pack = available.find((x) => x.id === pid)
          check(pack)
          g.versions[pid] = pack.version
        }
        const extras: Record<string, boolean> = {}
        for (const pack of available.filter((pack) => s.packs.includes(pack.id))) {
          for (const [name, fallback] of Object.entries(pack.settings ?? {})) {
            const key = pack.id + '.' + name
            extras[key] = typeof s.extras?.[key] === 'boolean' ? s.extras[key] : fallback
          }
        }
        check(
          g.players.every((p) =>
            heroCatalog().some((h) => p.hero === h.id && (!h.pack || s.packs.includes(h.pack))),
          ),
          'Change the selected expansion explorer first',
        )
        g.settings = { brutal: s.brutal, length: s.length, packs: [...s.packs], extras }
        if (!r.demo || g.party) g.players.forEach((x) => (x.ready = false))
        g.step++
        break
      }
      case 'remove':
        check(isHost && typeof v === 'string' && v !== id && (!member(g, v).online || r.demo))
        return leave(r, v)
      case 'ready':
        check(typeof v === 'boolean')
        p.ready = v
        break
      case 'start':
        check(isHost)
        start(r, now, rng, available)
        break
      default:
        throw Error('Lobby only')
    }
    return r
  }
  const pool = packs(g, available)
  if (g.phase === 'won') {
    if (a.type === 'spin') {
      check((id === g.winner || (!byId(g, g.winner!).online && isHost)) && g.spin === undefined)
      g.spin = Math.floor(rng() * prizes.length)
      if (g.spin !== prizes.length - 1) g.prize = g.spin
      g.step++
    } else if (a.type === 'prize') {
      check(
        (id === g.winner || (!byId(g, g.winner!).online && isHost)) &&
          g.spin === prizes.length - 1 &&
          g.prize === undefined &&
          typeof v === 'number' &&
          Number.isInteger(v) &&
          v >= 0 &&
          v < prizes.length - 1,
      )
      g.prize = v
      g.step++
    } else {
      check(
        isHost &&
          (g.prize !== undefined ||
            (g.party && !byId(g, g.winner!).online && a.type === 'lobby')) &&
          (a.type === 'again' || a.type === 'lobby'),
      )
      if (a.type === 'again') {
        g.players.forEach((x) => (x.ready = true))
        start(r, now, rng, available)
      } else {
        g.players = g.players.map((x) => ({ ...reset(x), online: x.online }))
        delete g.winner
        delete g.spin
        delete g.prize
        delete g.event
        g.active = ''
        g.tiles = []
        g.log = []
        g.effects = []
        g.turn = 0
        r.hidden = {}
        r.history = []
        r.votes = {}
        r.first = {}
        r.followups = []
        phase(r, 'lobby', now)
      }
    }
    return r
  }
  if (g.waiting.length) {
    check(g.waiting.includes(id), 'Already locked or waiting for another explorer')
    if (g.phase === 'fork') {
      check(a.type === 'route' && (v === 0 || v === 1))
      respond(r, id, v, now, rng, pool)
    } else if (a.type === 'shield' && g.phase === 'shield') {
      const eligible = penalties(g, id)
      const choice = eligible.length === 1 && v === undefined ? eligible[0] : v
      check(typeof choice === 'number' && eligible.includes(choice), 'Select the penalty to block')
      respond(r, id, choice, now, rng, pool)
    } else if (
      (a.type === 'sabotage' && g.phase === 'sabotage') ||
      (a.type === 'shield' && g.phase === 'defend')
    )
      respond(r, id, 1, now, rng, pool)
    else if (
      (a.type === 'pass' && !['shield', 'defend'].includes(g.phase)) ||
      (a.type === 'decline' && ['shield', 'defend'].includes(g.phase))
    )
      respond(r, id, null, now, rng, pool)
    else {
      check(a.type === 'choose' && privatePhases.includes(g.phase))
      const count = g.event!.kind === 'hall' ? g.players.length : g.event!.choices!.length
      check(typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < count)
      respond(r, id, v, now, rng, pool)
    }
    return r
  }
  if (g.phase === 'talk' && g.event?.kind === 'altar' && a.type === 'pass') {
    turn(r, now)
    return r
  }
  check(isActive, 'Wait for your turn')
  switch (g.phase) {
    case 'roll':
      check(a.type === 'roll' && live(g).length >= 2, 'Waiting for another explorer')
      g.capped = p.cursed
      p.cursed = false
      g.roll = die(rng, g.capped)
      log(g, p.name + ' rolled ' + g.roll + '.')
      if (p.items.reroll) phase(r, 'reroll', now, [], seconds.reroll)
      else sabotage(r, now, rng, pool)
      break
    case 'reroll':
      check(a.type === 'keep' || a.type === 'reroll')
      if (a.type === 'reroll') {
        check(p.items.reroll > 0)
        p.items.reroll--
        g.roll = die(rng, g.capped)
        log(g, 'Re-roll · ' + g.roll)
      }
      sabotage(r, now, rng, pool)
      break
    case 'fork':
      check(a.type === 'route' && (v === 0 || v === 1))
      p.routes[p.pos] = v
      log(g, p.name + ' took the ' + (v ? 'right' : 'left') + ' path.')
      if (g.remaining) walk(r, now, rng, pool)
      else phase(r, 'result', now)
      break
    case 'trap':
      check(a.type === 'trigger')
      resolveTrap(r, now, rng, pool)
      break
    case 'target':
      check(a.type === 'choose' && typeof v === 'string' && rivals(g).some((o) => o.id === v))
      resolveTrap(r, now, rng, pool, byId(g, v))
      break
    case 'chain':
      if (a.type === 'next' && r.followups.length) {
        ;(g.event!.layers ??= []).push(r.followups.shift()!)
        g.event!.more = !!r.followups.length
        g.step++
        break
      }
      check(a.type === 'pass' || a.type === 'end')
      turn(r, now)
      break
    case 'debate':
      check(a.type === 'next')
      phase(r, 'revote', now, live(g), seconds.vote)
      break
    case 'talk':
    case 'result':
      check(a.type === 'end' || a.type === 'pass')
      turn(r, now)
      break
    default:
      throw Error('Invalid phase')
  }
  return r
}
