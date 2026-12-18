// Same-browser simulator only. Each tab talks to a worker through the same
// projection as the Edge Function. IndexedDB serializes concurrent commands.
import { createRoom } from '../supabase/functions/_shared/engine'
import { release } from '../supabase/functions/_shared/releases'
import type { Identity, Room } from '../supabase/functions/_shared/model'
import type { RequestData } from '../supabase/functions/_shared/server'
import type { Snapshot } from './services'

export type SimRequest = RequestData | { op: 'roster'; code: string }
export type SimReply = {
  snapshot?: Snapshot
  roster?: Identity[]
  changed?: boolean
  error?: string
}
type RecordData = { room: Room; revision: number; expires: number; seats: Record<string, string> }
const day = 24 * 60 * 60 * 1000
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open('qc-party', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('rooms')
  open.onsuccess = () => resolve(open.result)
  open.onerror = () => reject(open.error)
})
const identifier = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')

function request(db: IDBDatabase, token: string, data: SimRequest) {
  return new Promise<SimReply>((resolve, reject) => {
    const tx = db.transaction('rooms', 'readwrite'),
      store = tx.objectStore('rooms')
    let reply: SimReply = {}
    tx.oncomplete = () => resolve(reply)
    tx.onabort = () => reject(tx.error ?? Error('Cannot save this simulated room.'))
    if (data.op === 'create') {
      const expired = store.openCursor()
      expired.onsuccess = () => {
        const entry = expired.result
        if (!entry) return
        if (entry.value.expires <= Date.now()) entry.delete()
        entry.continue()
      }
    }
    function load() {
      const code =
        data.op === 'create' ? String(100000 + Math.floor(Math.random() * 900000)) : data.code!
      const read = store.get(code)
      read.onsuccess = () => {
        try {
          const now = Date.now(),
            old: RecordData | undefined = read.result
          let room: Room
          const seats = old?.seats ?? {}
          let me = seats[token]
          if (data.op === 'create') {
            if (old) return load()
            me = seats[token] = identifier()
            room = createRoom(code, me, now, true)
            room.game.settings.length = 'Quick'
          } else {
            if (!old || old.expires <= now)
              throw Error(
                data.op === 'join'
                  ? 'Open the controller in the same browser profile as the TV. This simulation cannot connect separate phones.'
                  : 'Room unavailable',
              )
            room = old.room
            const { advance, join, act, leave } = release(room.game.rules)
            if (data.op === 'roster') {
              reply.roster = room.game.players.map(({ id, hero, name }) => ({ id, hero, name }))
              return
            }
            if (data.op === 'join') {
              me = seats[token] = identifier()
              room = join(room, { id: me, hero: data.hero!, name: data.name! }, now)
            } else {
              if (!me) throw Error('Room unavailable')
              if (data.op === 'leave') {
                room = leave(room, me)
                if (!room.game.host) {
                  store.delete(code)
                  reply.changed = true
                  return
                }
              } else if (data.op === 'act') room = act(room, me, data.action!, now)
              else room = advance(room, me, now)
            }
          }
          const changed =
            data.op !== 'sync' || JSON.stringify(old!.room.game) !== JSON.stringify(room.game)
          const revision = (old?.revision ?? 0) + Number(changed)
          if (data.op !== 'leave')
            reply.snapshot = { me, revision, now, game: release(room.game.rules).view(room, me) }
          if (changed || old!.expires < now + day - 60000) {
            for (const [key, id] of Object.entries(seats))
              if (id !== room.game.host && !room.game.players.some((p) => p.id === id))
                delete seats[key]
            store.put({ room, revision, seats, expires: now + day }, code)
          }
          reply.changed = changed
        } catch (error) {
          reply = { error: (error as Error).message }
        }
      }
    }
    load()
  })
}
self.onmessage = async ({ data }: { data: { id: number; token: string; body: SimRequest } }) => {
  const { id, token, body } = data
  try {
    self.postMessage({ id, ...(await request(await database, token, body)) })
  } catch {
    self.postMessage({ id, error: 'Allow browser storage to simulate a party.' })
  }
}
