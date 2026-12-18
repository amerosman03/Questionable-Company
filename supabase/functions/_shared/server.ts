import { release } from './releases.ts'
import { random, ruleset } from './config.ts'
import type { Action, Room } from './model.ts'

export type RequestData = {
  op: 'create' | 'join' | 'sync' | 'act' | 'leave'
  code?: string
  name?: string
  hero?: number
  party?: boolean
  action?: Action
}
export type RPC = (name: string, params: Record<string, unknown>) => Promise<unknown>
export async function handle(actor: string, data: RequestData, rpc: RPC) {
  const { op, action } = data
  if (!['create', 'join', 'sync', 'act', 'leave'].includes(op) || (op === 'act' && !action))
    throw Error('Invalid request')
  if (!(await rpc('qc_limit', { actor, op }))) throw Error('Too many requests. Wait a minute.')
  const who = { id: actor, name: data.name!, hero: data.hero! }
  for (let attempt = 0; attempt < 8; attempt++) {
    const room_code = op === 'create' ? String(100000 + Math.floor(random() * 900000)) : data.code
    if (typeof room_code !== 'string' || !/^\d{6}$/.test(room_code))
      throw Error('Enter a six-digit code')
    let document: Room,
      expected = 0
    const now = Date.now()
    if (op === 'create')
      document = release(ruleset).createRoom(room_code, data.party === true ? actor : who, now)
    else {
      const record = (await rpc('qc_read', { actor, room_code, joining: op === 'join' })) as {
        revision: number
        state: Room
      } | null
      if (!record) throw Error('Room unavailable')
      const { state } = record
      expected = record.revision
      const { leave, join, act, advance, view } = release(state.game.rules)
      if (op === 'leave') document = leave(state, actor)
      else if (op === 'join') document = join(state, who, now)
      else if (op === 'act') {
        if (state.actions.includes(actor + ':' + action!.id))
          return { game: view(state, actor), revision: expected, now }
        document = act(state, actor, action!, now)
      } else {
        document = advance(state, actor, now)
        if (
          now - state.seen[actor] < 10000 &&
          JSON.stringify(document.game) === JSON.stringify(state.game)
        )
          return { game: view(state, actor), revision: expected, now }
      }
    }
    const ok = await rpc('qc_save', {
      actor,
      room_code,
      expected,
      op,
      cmd: op === 'act' ? action!.type : '',
      nonce: op === 'act' ? action!.step : 0,
      document,
    })
    if (ok)
      return op === 'leave'
        ? { left: true }
        : { game: release(document.game.rules).view(document, actor), revision: expected + 1, now }
  }
  throw Error('Room busy. Try again.')
}
