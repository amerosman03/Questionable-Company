import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { handle, type RPC, type RequestData } from '../supabase/functions/_shared/server'
import type { Action, Game, Room } from '../supabase/functions/_shared/model'
import { active } from '../supabase/functions/_shared/model'

test('Postgres migration, service transactions, private reads and race handling', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const [host, guest, other, stranger] = Array.from({ length: 4 }, () => crypto.randomUUID())
  await db.exec(`
 create role authenticated;create role anon;create role service_role;
 create schema auth;create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 grant usage on schema auth to authenticated;
 `)
  await db.exec(readFileSync('supabase/migrations/202606010001_expeditions.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/202606010002_cleanup.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/202606010003_party_display.sql', 'utf8'))
  const rpc: RPC = async (name, params) => {
    const args = Object.values(params).map((x) => (typeof x === 'object' ? JSON.stringify(x) : x))
    const sql =
      'select public.' + name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as result'
    return (await db.query<{ result: unknown }>(sql, args)).rows[0].result
  }
  const create = await handle(host, { op: 'create', hero: 0, name: 'Ari' }, rpc)
  const code = create.game!.code
  const call = async (actor: string, body: RequestData) =>
    (await handle(actor, { ...body, code }, rpc)).game!
  const read = async () =>
    (await rpc('qc_read', { actor: host, room_code: code, joining: false })) as {
      revision: number
      state: Room
    }
  const send = (
    actor: string,
    step: number,
    type: Action['type'],
    value?: unknown,
    id = crypto.randomUUID(),
  ) => call(actor, { op: 'act', action: { step, type, value, id } })
  await t.test('nonmembers cannot read, write, or subscribe, even with the code', async () => {
    await assert.rejects(call(stranger, { op: 'sync' }), /unavailable/)
    await assert.rejects(send(stranger, 0, 'ready', true))
    await db.exec("set role authenticated;set test.uid='" + stranger + "'")
    assert.equal((await db.query('select * from public.qc_changes')).rows.length, 0)
    await assert.rejects(read(), /permission denied/)
    await assert.rejects(db.query('select * from qc_private.rooms'), /permission denied/)
    await assert.rejects(db.query('delete from public.qc_changes'), /permission denied/)
    await db.exec("set test.uid='" + host + "'")
    assert.deepEqual((await db.query('select code from public.qc_changes')).rows, [{ code }])
    await db.exec('reset role;set role anon')
    await assert.rejects(db.query('select * from public.qc_changes'), /permission denied/)
    await db.exec('reset role;set role service_role')
  })
  await t.test('party display has membership, no seat and only hosting commands', async () => {
    const display = crypto.randomUUID()
    const created = await handle(display, { op: 'create', party: true }, rpc)
    const partyCode = created.game!.code
    const dispatch = async (actor: string, body: RequestData) =>
      (await handle(actor, { ...body, code: partyCode }, rpc)).game!
    const action = (actor: string, type: Action['type'], step = 0, value?: unknown) =>
      dispatch(actor, { op: 'act', action: { id: crypto.randomUUID(), type, step, value } })
    const sync = () => dispatch(display, { op: 'sync' })
    assert.deepEqual((await sync()).players, [])
    await assert.rejects(action(display, 'ready', 0, true))
    await assert.rejects(dispatch(display, { op: 'join', name: 'Interloper', hero: 0 }))
    const ids = Array.from({ length: 6 }, () => crypto.randomUUID())
    const seat = (i: number) => dispatch(ids[i], { op: 'join', name: 'Guest ' + i, hero: i })
    await seat(0)
    await dispatch(ids[0], { op: 'leave' })
    assert.equal((await sync()).players.length, 0)
    await Promise.all(ids.map((_, i) => seat(i)))
    const lobby = await sync()
    assert.equal(lobby.players.length, 6)
    assert(lobby.players.every((p) => p.id !== display))
    await assert.rejects(dispatch(stranger, { op: 'join', name: 'Late', hero: 6 }))
    await assert.rejects(action(ids[0], 'settings', 0, lobby.settings))
    await assert.rejects(action(ids[0], 'start'))
    await Promise.all(ids.map((id) => action(id, 'ready', 0, true)))
    const playing = await action(display, 'start')
    await assert.rejects(action(display, 'roll', playing.step))
    assert.equal(playing.host, display)
    assert.equal(playing.active, (await sync()).active)
    assert.equal((await dispatch(ids[2], { op: 'sync' })).active, playing.active)
    await assert.rejects(dispatch(stranger, { op: 'sync' }))
    await dispatch(display, { op: 'leave' })
    await assert.rejects(sync())
    await assert.rejects(dispatch(ids[1], { op: 'sync' }))
  })
  let g: Game
  await t.test('two simultaneous joins retry stale revisions, then lock the roster', async () => {
    await Promise.all([
      call(guest, { op: 'join', hero: 1, name: 'Lee' }),
      call(other, { op: 'join', hero: 2, name: 'Kai' }),
    ])
    await assert.rejects(send(guest, 0, 'settings', create.game!.settings))
    for (const uid of [guest, other, host]) await send(uid, 0, 'ready', true)
    g = await send(host, 0, 'start')
    assert.equal(g.players.length, 3)
    assert(!('hidden' in g))
    await assert.rejects(call(stranger, { op: 'join', hero: 4, name: 'No' }))
    assert.equal((await call(guest, { op: 'sync' })).active, g.active)
  })
  await t.test(
    'duplicate rolls and simultaneous sabotage produce one authoritative outcome',
    async () => {
      let game = (await read()).state.game
      const id = crypto.randomUUID()
      const [a, b] = await Promise.all([
        send(game.active, game.step, 'roll', undefined, id),
        send(game.active, game.step, 'roll', undefined, id),
      ])
      assert.equal(a.roll, b.roll)
      game = await send(a.active, a.step, 'keep')
      const responses = await Promise.allSettled(
        game.waiting.map((uid) => send(uid, game.step, 'sabotage')),
      )
      assert.equal(responses.filter((r) => r.status === 'fulfilled').length, 1)
      game = await call(guest, { op: 'sync' })
      assert.equal(game.players.filter((p) => !p.items.sabotage).length, 1)
      assert.equal(game.phase, 'defend')
      const { state, revision } = await read()
      await assert.rejects(
        rpc('qc_save', {
          actor: game.active,
          room_code: code,
          expected: revision,
          op: 'act',
          cmd: 'roll',
          nonce: game.step,
          document: state,
        }),
        /phase/,
      )
      assert.equal(
        await rpc('qc_save', {
          actor: game.active,
          room_code: code,
          expected: revision - 1,
          op: 'sync',
          cmd: '',
          nonce: 0,
          document: state,
        }),
        false,
      )
    },
  )
  await t.test(
    'private submissions and hidden layout are absent from other responses',
    async () => {
      const record = await read(),
        state = record.state
      const g = state.game
      state.hidden = { '12': 'hidden' }
      g.tiles[g.roll!].event = 'ordinary'
      g.tiles[g.roll!].eye = true
      await rpc('qc_save', {
        actor: g.active,
        room_code: code,
        expected: record.revision,
        op: 'sync',
        cmd: '',
        nonce: 0,
        document: state,
      })
      let game = await send(g.active, g.step, 'shield')
      assert.equal(game.phase, 'predict')
      const [first, second] = game.waiting
      await send(first, game.step, 'choose', 0)
      const outsider = await call(second, { op: 'sync' })
      assert(!('hidden' in outsider))
      assert(!outsider.event?.votes)
      assert.equal(outsider.players.find((p) => p.id === first)!.items.eye, 3)
      assert.equal((await read()).state.votes[first], 0)
      game = await send(second, game.step, 'pass')
      assert(!game.event?.votes)
      game = await send(game.active, game.step, 'choose', 0)
      assert.equal(game.event!.votes![first], 0)
      assert.equal(active(game).pos, game.roll)
    },
  )
  await t.test('rate limit and cleanup remove expired state and membership', async () => {
    for (let i = 0; i < 11; i++) await rpc('qc_limit', { actor: stranger, op: 'join' })
    assert.equal(await rpc('qc_limit', { actor: stranger, op: 'join' }), false)
    await db.exec(
      "reset role;update qc_private.rooms set expires_at=now()-interval '1 minute';select public.qc_cleanup()",
    )
    assert.equal((await db.query('select * from qc_private.members')).rows.length, 0)
    assert.equal((await db.query('select * from qc_private.rooms')).rows.length, 0)
  })
})
