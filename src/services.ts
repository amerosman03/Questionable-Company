import { createRoom, join } from '../supabase/functions/_shared/engine'
import type { Action, Game, Identity, Room } from '../supabase/functions/_shared/model'
import { expansions, type Pack } from '../supabase/functions/_shared/content'
import { release } from '../supabase/functions/_shared/releases'
import type { RequestData } from '../supabase/functions/_shared/server'
import type { SupabaseClient } from '@supabase/supabase-js'

// Insecure LAN previews may lack randomUUID. Online identity always comes from Auth.
export const uniqueId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured = !!(url && key)
type Profile = Omit<Identity, 'id'>
export type Snapshot = { game: Game; me: string; revision: number; now: number }
export interface Session {
  demo: boolean
  simulated?: boolean
  sync(): Promise<Snapshot>
  send(a: Action, as?: string): Promise<Snapshot>
  add(p: Profile): Promise<Snapshot>
  leave(): Promise<void>
  listen(refresh: () => void): () => void
}
export const demoKey = 'qc:practice:1',
  onlineKey = 'qc:online:1'
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* Session still playable without storage. */
  }
}
export function practice(resume = false, pack?: Pack): Session {
  const pool = pack ? [...expansions, pack] : expansions
  const now = Date.now()
  let r: Room
  if (resume) {
    r = JSON.parse(localStorage.getItem(demoKey)!)
    if (r.game.settings.packs.some((id) => !pool.find((p) => p.id === id)))
      throw Error('Reimport the private deck in Settings to resume.')
  } else {
    r = createRoom('DEMO', { name: 'Alex', hero: 0, id: uniqueId() }, now, true)
    r = join(r, { name: 'Sam', hero: 3, id: uniqueId() }, now)
    r = join(r, { name: 'Riley', hero: 1, id: uniqueId() }, now)
    r.game.players.forEach((p) => (p.ready = true))
    r.game.settings.length = 'Quick'
  }
  const { act, advance, view } = release(r.game.rules)
  let revision = 0
  function current() {
    save(demoKey, JSON.stringify(r))
    const g = r.game
    const me = g.waiting[0] ?? (g.phase === 'lobby' || g.prize !== undefined ? g.host : g.active)
    return { game: view(r, me), me, revision: ++revision, now: Date.now() }
  }
  return {
    demo: true,
    async sync() {
      r = advance(r, r.game.host, Date.now(), undefined, pool)
      return current()
    },
    async add(p) {
      r = join(r, { ...p, id: uniqueId() }, Date.now())
      r.game.players.at(-1)!.ready = true
      return current()
    },
    async send(a, as) {
      const g = r.game
      const id =
        as ?? g.waiting[0] ?? (g.phase === 'lobby' || g.prize !== undefined ? g.host : g.active)
      r = act(r, id, a, Date.now(), undefined, pool)
      if (a.type === 'profile') r.game.players.find((p) => p.id === id)!.ready = true
      return current()
    },
    async leave() {
      localStorage.removeItem(demoKey)
    },
    listen() {
      return () => {}
    },
  }
}
let client: SupabaseClient
export async function online(
  start: RequestData,
): Promise<{ session: Session; snapshot: Snapshot }> {
  const { createClient } = await import('@supabase/supabase-js')
  client ??= createClient(url, key)
  let auth = (await client.auth.getSession()).data.session
  if (!auth) {
    const { data, error } = await client.auth.signInAnonymously()
    if (error || !data.session) throw Error('Anonymous sign-in unavailable. Check Supabase Auth.')
    auth = data.session
  }
  const me = auth.user.id
  async function request(body: RequestData): Promise<Snapshot> {
    const { data, error } = await client.functions.invoke('game', { body })
    if (error) {
      const issue = await error.context?.json?.().catch(() => null)
      throw Error(issue?.error || 'Connection lost. Check your network and Supabase configuration.')
    }
    return { ...data, me }
  }
  const snapshot = await request(start).catch((err) => {
      if (start.op === 'sync' && err.message === 'Room unavailable')
        localStorage.removeItem(onlineKey)
      throw err
    }),
    code = snapshot.game.code
  save(onlineKey, code)
  const session: Session = {
    demo: false,
    sync: () => request({ op: 'sync', code }),
    send: (action) => request({ op: 'act', action, code }),
    async add() {
      throw Error('Invite friends with your code')
    },
    async leave() {
      await request({ op: 'leave', code })
      localStorage.removeItem(onlineKey)
    },
    listen(refresh) {
      const channel = client
        .channel('room-' + uniqueId())
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'qc_changes', filter: 'code=eq.' + code },
          refresh,
        )
        .subscribe()
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
  return { session, snapshot }
}
