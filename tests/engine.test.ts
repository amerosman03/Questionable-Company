import test from 'node:test'
import assert from 'node:assert/strict'
import { act, advance, createRoom, join, leave, view } from '../supabase/functions/_shared/engine'
import {
  active,
  canShield,
  byId,
  type Room,
  type Command,
  type Action,
} from '../supabase/functions/_shared/model'
import { generate, tileAt } from '../supabase/functions/_shared/board'
import {
  lengths,
  inventory,
  traps,
  prizes,
  categories,
  events,
  type Event,
  type Length,
} from '../supabase/functions/_shared/config'
import { draw, base, expansions } from '../supabase/functions/_shared/content'

const now = 1000000
const identity = (n: number) => ({ id: 'p' + n, name: 'Player ' + n, hero: n })
function lobby(count = 3) {
  let r = createRoom('123456', identity(0), now)
  for (let i = 1; i < count; i++) r = join(r, identity(i), now)
  r.game.players.forEach((p) => (p.ready = true))
  return r
}
let seq = 0
function cmd(r: Room, type: Command, value?: unknown): Action {
  return { id: String(++seq), step: r.game.step, type, value }
}
function send(r: Room, type: Command, value?: unknown, id?: string, rng = 0.999) {
  return act(
    r,
    id ?? r.game.waiting[0] ?? (r.game.phase === 'lobby' ? r.game.host : r.game.active),
    cmd(r, type, value),
    now,
    () => rng,
  )
}
function start(count = 3) {
  return send(lobby(count), 'start')
}
function setup(event: Event = 'ordinary', pos = 3, count = 3) {
  const r = start(count),
    g = r.game
  r.hidden = {}
  for (const p of g.players) {
    p.items.reroll = 0
    p.items.sabotage = 0
  }
  active(g).pos = pos - 1
  const tile = tileAt(g.tiles, active(g), pos)
  tile.event = 'ordinary'
  tile.eye = event === 'eye'
  if (event === 'hidden' || event === 'mirrors') r.hidden[tile.id] = event
  else if (event === 'cross') g.players[1].pos = pos
  else if (event !== 'eye') tile.event = event
  return r
}
function land(event: Event = 'ordinary', pos = 3, count = 3) {
  return send(setup(event, pos, count), 'roll', undefined, undefined, 0)
}
function vote(r: Room, ...answers: (number | null)[]) {
  for (const x of answers) r = x === null ? send(r, 'pass') : send(r, 'choose', x)
  return r
}
function trap(index: number, pos = 4) {
  const r = land('trap', pos)
  r.game.event!.trap = index
  return send(r, 'trigger')
}
test('two to six distinct explorers, only ready rooms start, only host sets rules', () => {
  for (const n of [2, 6]) {
    const r = lobby(n)
    assert.throws(() => send(r, 'start', undefined, 'p1'))
    assert.throws(() => send(r, 'settings', r.game.settings, 'p1'))
    const g = send(r, 'start', undefined, undefined, 0).game
    assert.notDeepEqual(
      g.players.map((p) => p.id),
      r.game.players.map((p) => p.id),
    )
    assert.equal(g.players.length, n)
    for (const p of g.players) assert.deepEqual(p.items, inventory)
  }
  assert.throws(() => send(lobby(1), 'start'))
  assert.throws(() => join(lobby(6), identity(6), now))
  assert.throws(() => join(lobby(), { ...identity(4), hero: 1 }, now))
  assert.throws(() => send(send(lobby(), 'ready', false), 'start'))
})
test('random boards meet all allocations and hide only ordinary unmarked tiles', () => {
  const layouts = new Set<string>()
  for (const length of Object.keys(lengths) as Length[]) {
    for (let i = 0; i < 150; i++) {
      const b = generate(length, Math.random),
        spec = lengths[length]
      layouts.add(JSON.stringify(b.hidden))
      assert.equal(b.tiles.at(-1)!.index, spec.finish)
      for (const key of ['hall', 'trap', 'altar', 'dispute', 'fork'] as const)
        assert.equal(b.tiles.filter((t) => t.event === key).length, spec[key])
      for (const key of ['hidden', 'mirrors'] as const)
        assert.equal(Object.values(b.hidden).filter((v) => v === key).length, spec[key])
      assert.equal(b.tiles.filter((t) => t.eye).length, spec.eye)
      for (const t of b.tiles) {
        if (t.eye || b.hidden[t.id]) assert.equal(t.event, 'ordinary')
        if (t.eye) assert(!b.hidden[t.id])
        if (t.event === 'fork')
          assert.deepEqual(
            b.tiles.filter((c) => c.fork === t.index).map((c) => c.side),
            [0, 1, 0, 1],
          )
      }
    }
  }
  assert(layouts.size > 400)
})
test('die distribution, exact victory, overshoot, immutable winner and single wheel', () => {
  for (let i = 0; i < 60; i++)
    assert.equal(
      send(start(), 'roll', undefined, undefined, i / 60).game.roll,
      1 + Math.floor(i / 10),
    )
  const r = setup()
  active(r.game).pos = 32
  assert.equal(send(r, 'roll').game.phase, 'result')
  assert.equal(active(send(r, 'roll').game).pos, 32)
  const won = send(r, 'roll', undefined, undefined, 0.4)
  assert.equal(won.game.winner, 'p0')
  assert.equal(active(won.game).pos, 35)
  assert.throws(() => send(won, 'sabotage', undefined, 'p1'))
  assert.throws(() => send(won, 'roll'))
  assert.throws(() => send(won, 'spin', undefined, 'p1'))
  const choice = send(won, 'spin')
  assert.equal(choice.game.spin, prizes.length - 1)
  assert.throws(() => send(choice, 'spin'))
  const prize = send(choice, 'prize', 2)
  assert.throws(() => send(prize, 'prize', 3))
  assert.equal(send(prize, 'again').game.phase, 'roll')
  assert.equal(send(prize, 'lobby').game.phase, 'lobby')
})
test('reroll, sabotage and Immunity commit once. Racing attacks cannot charge another token', () => {
  let r = send(start(), 'roll')
  assert.equal(r.game.phase, 'reroll')
  assert.throws(() => send(r, 'sabotage', undefined, 'p1'))
  r = send(r, 'reroll', undefined, undefined, 0.3)
  assert.equal(active(r.game).items.reroll, 0)
  assert.equal(r.game.roll, 2)
  const attack = cmd(r, 'sabotage')
  r = act(r, 'p1', attack, now)
  assert.equal(r.game.phase, 'defend')
  assert.throws(() => act(r, 'p2', attack, now))
  assert.deepEqual(act(r, 'p1', attack, now), r)
  r = send(r, 'shield')
  assert.deepEqual(
    r.game.players.map((p) => p.items.sabotage),
    [1, 0, 1],
  )
  assert.equal(active(r.game).items.shield, 0)
  assert.equal(active(r.game).pos, 2)
  assert.throws(() => send(r, 'reroll'))
})
test('exact winning roll can be sabotaged, no protection at six, forced result final', () => {
  let r = start(2)
  active(r.game).pos = 29
  assert(!canShield(active(r.game), 35))
  r = send(send(r, 'roll'), 'keep')
  assert(!r.game.winner)
  r = send(r, 'sabotage', undefined, undefined, 0.17)
  assert.equal(active(r.game).pos, 31)
  assert.equal(r.game.roll, 2)
  assert.equal(active(r.game).items.reroll, 1)
  assert.equal(active(r.game).items.shield, 1)
  assert.throws(() => send(r, 'reroll'))
})
test('negative consequences wait for independent defenses, trap floor, curse, swap and bonus ceiling', () => {
  let r = trap(0)
  assert.equal(r.game.phase, 'shield')
  assert.equal(active(r.game).pos, 4)
  assert.equal(active(send(r, 'shield').game).pos, 4)
  assert.equal(active(send(r, 'decline').game).pos, 1)
  assert.equal(active(send(trap(0, 1), 'decline').game).pos, 0)
  assert.equal(active(trap(0, 29).game).pos, 26)
  assert.equal(active(trap(1, 33).game).pos, 34)
  assert.equal(active(trap(9, 33).game).pos, 34)
  assert.equal(trap(9).game.phase, 'result')
  r = send(trap(5), 'choose', 'p1')
  assert.deepEqual(
    send(r, 'shield').game.players.map((p) => p.pos),
    [4, 0, 0],
  )
  assert.deepEqual(
    send(r, 'decline').game.players.map((p) => p.pos),
    [0, 4, 0],
  )
  r = send(trap(4), 'decline')
  assert(active(r.game).cursed)
  r.game.phase = 'roll'
  assert.equal(send(r, 'roll').game.roll, 3)
  assert.equal(active(send(trap(4), 'shield').game).cursed, false)
  for (let i = 0; i < traps.length; i++)
    assert(['result', 'target', 'shield'].includes(trap(i).game.phase))
})
test('prediction and pass confidentiality, active lock, wrong answer shield and correct +2', () => {
  let r = land('eye', 3, 4)
  r.game.players[1].pos = 33
  r.game.players[2].pos = 11
  assert.throws(() => send(r, 'choose', 0, 'p0'))
  assert.throws(() => send(r, 'choose', 6))
  r = vote(r, 0)
  assert.throws(() => send(r, 'choose', 0, 'p1'))
  assert.equal(view(r, 'p1').players[1].items.eye, 2)
  assert.equal(view(r, 'p0').players[1].items.eye, 3)
  r = vote(r, 1, null)
  assert.equal(r.game.phase, 'answer')
  assert.equal(view(r, 'p0').event?.votes, undefined)
  r = vote(r, 0)
  assert.deepEqual(r.game.event?.votes, { p1: 0, p2: 1, p3: null })
  assert.deepEqual(
    r.game.players.map((p) => p.items.eye),
    [3, 2, 2, 3],
  )
  assert.equal(send(r, 'decline').game.players[2].pos, 10)
  r = send(r, 'shield')
  assert.deepEqual(
    r.game.players.map((p) => p.pos),
    [3, 34, 11, 0],
  )
  assert.equal(r.game.phase, 'result')
  assert(!r.game.winner)
})
test('Crossing Fates replaces hidden events, selects one occupant and requires both opinions', () => {
  let r = setup('hidden')
  r.game.players[1].pos = 3
  r.game.players[2].pos = 3
  r = send(r, 'roll', undefined, undefined, 0)
  assert.equal(r.game.event?.kind, 'cross')
  assert.equal(r.game.waiting.length, 2)
  assert.equal(r.hidden['3'], 'hidden')
  assert.equal(r.game.event!.choices!.length, 2)
  assert(!vote(r, 0).game.event!.votes)
  assert.deepEqual(
    vote(r, 0, 0).game.players.map((p) => p.pos),
    [4, 4, 3],
  )
  assert.deepEqual(
    vote(r, 0, null).game.players.map((p) => p.pos),
    [3, 3, 3],
  )
  r = vote(r, 0, 1)
  assert.equal(r.game.waiting.length, 2)
  assert.deepEqual(
    send(send(r, 'shield'), 'decline').game.players.map((p) => p.pos),
    [3, 2, 3],
  )
})
test('branch movement pauses mid-roll, rejoins, same progress on different paths is not a collision', () => {
  let r = setup()
  const fork = r.game.tiles.find((t) => t.event === 'fork')!.index
  active(r.game).pos = fork - 1
  r.game.players[1].pos = fork + 1
  r = send(r, 'roll', undefined, undefined, 0.2)
  assert.equal(r.game.phase, 'fork')
  assert.equal(r.game.remaining, 1)
  assert.throws(() => send(r, 'route', 2))
  assert.equal(send(r, 'route', 0).game.event?.kind, 'cross')
  r = send(r, 'route', 1)
  assert.notEqual(r.game.event?.kind, 'cross')
  assert.equal(tileAt(r.game.tiles, active(r.game)).side, 1)
  assert.equal(tileAt(r.game.tiles, active(r.game), fork + 3).side, undefined)
})
test('Hall self votes, self predictions, private phases, ties, rewards', () => {
  let r = vote(land('hall'), 0, 1, 2)
  assert.equal(r.game.phase, 'forecast')
  assert(!view(r, 'p2').event!.votes)
  r = vote(r, 0, 1)
  assert(!view(r, 'p1').event!.second)
  r = vote(r, 2)
  assert.deepEqual(r.game.event!.tally, [1, 1, 1])
  assert.equal(r.game.event!.correct!.length, 3)
  assert.deepEqual(
    r.game.players.map((x) => x.pos),
    [4, 1, 1],
  )
  r = vote(land('hall'), 0, 0, 1, 2, 0, 1)
  assert.deepEqual(r.game.event!.correct, ['p1'])
})
test('secret rooms consume once, reveal one layer, mirrors release each vote only after locking', () => {
  let r = setup('hidden')
  assert(!('hidden' in view(r, 'p1')))
  assert.throws(() => view(r, 'other'))
  r = send(r, 'roll', undefined, undefined, 0)
  assert(!r.hidden['3'])
  assert(!r.game.event!.layers)
  assert(!('followups' in view(r, 'p0')))
  r = send(r, 'next')
  assert.equal(r.game.event!.layers!.length, 1)
  r = vote(land('mirrors'), 0, 1, 0)
  assert.equal(r.game.phase, 'debate')
  assert.deepEqual(r.game.event!.votes, { p0: 0, p1: 1, p2: 0 })
  assert(!r.hidden['3'])
  r = vote(send(r, 'next'), 1, 0)
  assert(!r.game.event!.second)
  r = vote(r, 1)
  assert.deepEqual(r.game.event!.second, { p0: 1, p1: 0, p2: 1 })
  assert.equal(r.game.phase, 'result')
})
test('altar substitutes an actual rival and any player can pass', () => {
  const r = land('altar')
  assert(r.game.event!.question!.includes(byId(r.game, r.game.event!.target!).name))
  assert.equal(send(r, 'pass', undefined, 'p2').game.turn, 2)
})
test('question pool minimums, valid options, no repeats before exhaustion, brutal switch', () => {
  const qs = base.questions
  assert.equal(new Set(qs.map((q) => q.id)).size, qs.length)
  for (const [kind, n] of Object.entries({
    ordinary: 100,
    eye: 60,
    cross: 40,
    hall: 40,
    altar: 48,
    dispute: 30,
    hidden: 20,
  })) {
    const eligible = qs.filter((q) => q.eligible_events.includes(events[kind as Event]))
    assert(eligible.length >= n)
    if (kind === 'eye' || kind === 'cross')
      assert(
        eligible.every((q) => q.choices.length === 2 || (kind === 'eye' && q.choices.length === 3)),
      )
  }
  for (const category of categories)
    assert(qs.some((q) => q.category === category && q.eligible_events.includes(events.eye)))
  const hist: string[] = []
  for (let i = 0; i < 48; i++) draw([base], 'altar', '', 1, true, hist, Math.random)
  assert.equal(hist.length, 48)
  for (let i = 0; i < 200; i++)
    assert(!draw([base], 'altar', '', 2, false, hist, Math.random).brutal)
})
test('pack settings and version pin enforced', () => {
  const s = { length: 'Quick', brutal: false, packs: [expansions[0].id] }
  const r = send(lobby(), 'settings', s)
  assert.equal(r.game.versions[expansions[0].id], expansions[0].version)
  assert.throws(() => send(lobby(), 'settings', { ...s, packs: ['bogus'] }))
  r.game.players.forEach((p) => (p.ready = true))
  const g = send(r, 'start')
  assert.equal(g.game.finish, 20)
  g.game.rules = 'unknown'
  assert.throws(() => send(g, 'roll'))
})
test('timeouts are passes and discussions stay open. Reconnect and migrate host without inventing votes', () => {
  let r = land('eye')
  r.demo = true
  r = advance(r, 'p0', r.game.deadline)
  assert.equal(r.game.phase, 'answer')
  assert(r.game.players.every((p) => p.items.eye === 3))
  r = advance(r, 'p0', r.game.deadline)
  assert.equal(r.game.phase, 'result')
  assert.equal(advance(r, 'p0', now + 990000).game.phase, 'result')
  let s = start()
  s.seen.p2 = now + 40000
  s = advance(s, 'p1', now + 46000)
  assert.equal(s.game.host, 'p1')
  assert.equal(s.game.active, 'p1')
  s = join(s, identity(0), now + 47000)
  assert(s.game.players[0].online)
  const c = advance(leave(vote(land('cross'), 0), 'p1'), 'p0', now)
  assert.equal(c.game.phase, 'result')
  assert.equal(active(c.game).pos, 3)
})

test('full seeded campaigns with two to six explorers reach one legitimate victory at every length', () => {
  let seed = 11335
  const rng = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const seen = new Set<string>()
  for (const length of Object.keys(lengths) as Length[])
    for (let n = 2; n <= 6; n++) {
      let r = lobby(n)
      r.game.settings.length = length
      r = act(r, 'p0', cmd(r, 'start'), now, rng)
      for (let i = 0; i < 1800 && !r.game.winner; i++) {
        const g = r.game,
          me = g.waiting[0] ?? g.active
        const send = (type: Command, value?: unknown) => {
          r = act(r, me, cmd(r, type, value), now, rng)
        }
        if (g.event) seen.add(g.event.kind)
        switch (g.phase) {
          case 'roll':
            send('roll')
            break
          case 'reroll':
            send(rng() < 0.2 ? 'reroll' : 'keep')
            break
          case 'sabotage':
            send(rng() < 0.1 ? 'sabotage' : 'pass')
            break
          case 'shield':
          case 'defend':
            send(rng() < 0.6 ? 'shield' : 'decline')
            break
          case 'fork':
            send('route', rng() < 0.5 ? 0 : 1)
            break
          case 'target':
            send('choose', g.players.find((p) => p.id !== me)!.id)
            break
          case 'trap':
            send('trigger')
            break
          case 'chain':
            send(g.event!.more ? 'next' : 'end')
            break
          case 'debate':
            send('next')
            break
          case 'talk':
          case 'result':
            send('end')
            break
          case 'vote':
          case 'revote':
          case 'predict':
          case 'answer':
          case 'forecast':
            send('choose', Math.floor(rng() * 2))
            break
          default:
            assert.fail(g.phase)
        }
        for (const p of r.game.players) {
          assert(tileAt(r.game.tiles, p))
          assert(p.pos >= 0 && p.pos <= r.game.finish)
          for (const [key, v] of Object.entries(p.items))
            assert(v >= 0 && v <= inventory[key as keyof typeof inventory])
        }
      }
      assert(r.game.winner)
      assert.equal(active(r.game).pos, lengths[length].finish)
      assert.equal(r.game.players.filter((x) => x.pos === r.game.finish).length, 1)
    }
  for (const k of [
    'hall',
    'cross',
    'mirrors',
    'dispute',
    'trap',
    'eye',
    'hidden',
    'altar',
    'ordinary',
  ])
    assert(seen.has(k), k)
})

test('a bonus through a fork asks the recipient, preserves the route on retreat and never fires its landing', () => {
  let r = land('eye')
  const g = r.game,
    fork = g.tiles.find((t) => t.event === 'fork')!.index
  g.players[1].pos = fork - 1
  r = vote(r, 0, null, 0)
  assert.equal(r.game.phase, 'fork')
  assert.deepEqual(r.game.waiting, ['p1'])
  assert.throws(() => send(r, 'route', 1, 'p0'))
  const timeout = advance({ ...r, demo: true }, 'p1', r.game.deadline)
  assert.equal(timeout.game.players[1].routes[fork], 0)
  r = send(r, 'route', 1)
  assert.equal(r.game.phase, 'result')
  assert.equal(r.game.event?.kind, 'eye')
  const recipient = r.game.players[1]
  assert.equal(tileAt(r.game.tiles, recipient).side, 1)
  assert.equal(tileAt(r.game.tiles, recipient, fork + 3).side, undefined)
  assert.equal(tileAt(r.game.tiles, recipient, fork + 2).side, 1)
})
test('an expansion can offer multiple penalties while one token only protects the chosen effect', () => {
  const pack = {
    id: 'ruins',
    version: '1.0.0',
    name: 'Ruins',
    description: 'Fixture',
    questions: [],
    settings: { 'Hard traps': true },
    traps: [
      {
        name: 'Sands',
        description: 'Two penalties',
        resolve: () => [
          { id: 'p0', delta: -2 },
          { id: 'p0', curse: true, delta: 0 },
        ],
      },
    ],
  }
  const r = land('trap')
  r.game.versions[pack.id] = pack.version
  r.game.settings.packs.push(pack.id)
  r.game.event!.trap = traps.length
  r.game.event!.extraTrap = ['Sands', 'Two penalties']
  const trigger = act(r, 'p0', cmd(r, 'trigger'), now, () => 0, [pack])
  assert.deepEqual(trigger.game.waiting, ['p0'])
  assert.throws(() => act(trigger, 'p0', cmd(trigger, 'shield'), now, () => 0, [pack]))
  const protectedPlayer = active(
    act(trigger, 'p0', cmd(trigger, 'shield', 1), now, () => 0, [pack]).game,
  )
  assert.equal(protectedPlayer.items.shield, 0)
  assert.equal(protectedPlayer.cursed, false)
  assert.equal(protectedPlayer.pos, 1)
})
test('a room can finish on a retained pack version after a new deck is deployed', async () => {
  const { retired } = await import('../supabase/functions/_shared/content')
  const pack = expansions[0]
  const r = send(lobby(), 'settings', { length: 'Standard', brutal: true, packs: [pack.id] })
  r.game.players.forEach((p) => (p.ready = true))
  const playing = send(r, 'start')
  const replacement = { ...pack, version: '2.0.0' }
  assert.throws(() => advance(playing, 'p0', now, Math.random, [replacement]))
  retired.push(pack)
  try {
    const next = act(playing, 'p0', cmd(playing, 'roll'), now, Math.random, [replacement])
    assert.equal(next.game.versions[pack.id], pack.version)
    assert.equal(next.game.phase, 'reroll')
  } finally {
    retired.pop()
  }
})
test('declined defensive choices expire without spending the token', () => {
  let r = send(start(2), 'roll', undefined, undefined, 0)
  r.demo = true
  r = advance(r, 'p0', r.game.deadline)
  assert.equal(r.game.phase, 'sabotage')
  const pass = advance(r, 'p0', r.game.deadline)
  assert.equal(pass.game.players[1].items.sabotage, 1)
  assert.equal(active(pass.game).pos, 1)
  r = send(r, 'sabotage')
  r = advance(r, 'p0', r.game.deadline, () => 0.25)
  assert.equal(active(r.game).items.shield, 1)
  assert.equal(r.game.roll, 2)
  const penalty = trap(0)
  penalty.demo = true
  const after = advance(penalty, 'p0', penalty.game.deadline)
  assert.equal(active(after.game).items.shield, 1)
  assert.equal(active(after.game).pos, 1)
})

test('disconnecting cannot cancel a committed fork crossing or an automatic trap', () => {
  let r = land('trap', 6)
  r.game.event!.trap = 0
  r = advance(leave(r, 'p0'), 'p1', now)
  assert.equal(r.game.players[0].pos, 3)
  assert.equal(r.game.players[0].items.shield, 1)
  assert.equal(r.game.active, 'p1')
  assert.equal(r.game.phase, 'roll')
  const f = start()
  const fork = f.game.tiles.find((t) => t.event === 'fork')!.index
  active(f.game).pos = fork
  active(f.game).items.reroll = 0
  for (const p of f.game.players) p.items.sabotage = 0
  const dest = tileAt(f.game.tiles, active(f.game), fork + 1)
  dest.event = 'ordinary'
  dest.eye = false
  f.hidden = {}
  const waiting = send(f, 'roll', undefined, 'p0', 0)
  assert.equal(waiting.game.phase, 'fork')
  const resumed = advance(leave(waiting, 'p0'), 'p1', now)
  assert.equal(resumed.game.players[0].pos, fork + 1)
  assert.equal(resumed.game.players[0].routes[fork], 0)
  assert.equal(resumed.game.active, 'p1')
})

function partySetup(kind: Event, count = 3) {
  const room = setup(kind, 3, count)
  room.game.party = true
  room.game.host = 'screen'
  room.game.displayOnline = true
  room.seen.screen = now
  return room
}
function partyLand(kind: Event, count = 3) {
  return send(partySetup(kind, count), 'roll', undefined, undefined, 0)
}
test('the TV never receives sealed votes, predictions, token spending or hidden locations', () => {
  const screen = (r: Room) => view(r, 'screen')
  for (const kind of ['eye', 'cross', 'hall', 'mirrors', 'dispute'] as const) {
    const first = partyLand(kind)
    assert.throws(() => send(first, 'choose', 0, 'screen'))
    const middle = vote(first, 0)
    const publicState = screen(middle)
    assert.equal(publicState.waiting.length, publicState.decisions! - 1)
    for (const key of ['hidden', 'history', 'votes', 'first', 'followups', 'seen', 'actions'])
      assert(!(key in publicState))
    assert.equal(publicState.event!.votes, undefined)
    assert.equal(publicState.event!.second, undefined)
    assert.equal(publicState.event!.answer, undefined)
    if (kind === 'eye') {
      assert.equal(publicState.players[1].items.eye, 3)
      assert.equal(view(middle, 'p1').players[1].items.eye, 2)
      assert.throws(() => send(middle, 'choose', 0, 'p0'))
      const locked = vote(middle, 1)
      assert.equal(screen(locked).event!.votes, undefined)
      const reveal = screen(vote(locked, 0))
      assert.deepEqual(reveal.event!.votes, { p1: 0, p2: 1 })
      assert.equal(reveal.event!.answer, 0)
      assert.deepEqual(
        reveal.effects.map((x) => x.delta),
        [2, -1],
      )
    } else if (kind === 'cross') {
      assert.deepEqual(screen(vote(middle, 1)).event!.votes, { p0: 0, p1: 1 })
    } else {
      const locked = vote(middle, 1, 1)
      if (kind === 'hall') {
        const predictions = vote(locked, 1, 0)
        assert.equal(screen(predictions).event!.tally, undefined)
        assert.equal(screen(predictions).event!.votes, undefined)
        const reveal = screen(vote(predictions, 1))
        assert.deepEqual(reveal.event!.tally, [1, 2, 0])
        assert.deepEqual(reveal.event!.second, { p0: 1, p1: 0, p2: 1 })
        assert.deepEqual(
          reveal.effects.map((x) => x.id),
          ['p0', 'p2'],
        )
      } else {
        assert.deepEqual(screen(locked).event!.votes, { p0: 0, p1: 1, p2: 1 })
        if (kind === 'mirrors') {
          const second = vote(send(locked, 'next'), 1, 0)
          assert.equal(screen(second).event!.second, undefined)
          assert.deepEqual(screen(vote(second, 0)).event!.second, { p0: 1, p1: 0, p2: 0 })
        }
      }
    }
  }
  const secret = partySetup('hidden')
  assert(Object.keys(secret.hidden).length > 0)
  assert(!('hidden' in screen(secret)))
  const chain = send(secret, 'roll', undefined, undefined, 0)
  assert.equal(screen(chain).event!.layers, undefined)
  assert.deepEqual(screen(send(chain, 'next')).event!.layers, [chain.followups[0]])
})
test('a missing display pauses the vote without inheriting a seat and reconnects as host', () => {
  const room = partyLand('hall')
  room.seen.screen = now - 46000
  const away = advance(room, 'p1', now)
  assert.equal(away.game.displayOnline, false)
  assert.throws(() => send(away, 'choose', 0, 'p1'), /TV to reconnect/)
  const later = now + 60000
  let waiting = away
  for (const p of away.game.players) waiting = advance(waiting, p.id, later)
  const back = advance(waiting, 'screen', later)
  assert.equal(back.game.host, 'screen')
  assert.equal(back.game.displayOnline, true)
  assert.equal(back.game.deadline, room.game.deadline + 60000)
  assert.deepEqual(back.game.waiting, room.game.waiting)
  assert.deepEqual(back.votes, {})
})
test('only the winning controller spins and picks a prize, only the display replays', () => {
  const r = partySetup('ordinary', 6)
  active(r.game).pos = r.game.finish - 1
  const won = send(r, 'roll', undefined, undefined, 0)
  assert.equal(won.game.winner, 'p0')
  assert.throws(() => send(won, 'spin', undefined, 'screen'))
  assert.throws(() => send(won, 'spin', undefined, 'p1'))
  const wheel = send(won, 'spin')
  assert.throws(() => send(wheel, 'prize', 1, 'screen'))
  const selected = send(wheel, 'prize', 2)
  assert.throws(() => send(selected, 'again'))
  const replay = send(selected, 'again', undefined, 'screen')
  assert.equal(replay.game.phase, 'roll')
  assert.equal(replay.game.players.length, 6)
  assert(!replay.game.players.some((p) => p.id === 'screen'))
  assert.equal(send(selected, 'lobby', undefined, 'screen').game.phase, 'lobby')
})
