import Simulator from './partyWorker?worker'
import type { SimRequest, SimReply } from './partyWorker'
import type { RequestData } from '../supabase/functions/_shared/server'
import { uniqueId, type Session } from './services'

export const screenKey = 'qc:screen',
  seatKey = 'qc:controller'
function connect(token: string) {
  const worker = new Simulator()
  let serial = 0
  const pending = new Map<number, (reply: SimReply) => void>()
  worker.onmessage = ({ data }) => {
    pending.get(data.id)?.(data)
    pending.delete(data.id)
  }
  function close() {
    worker.terminate()
    for (const done of pending.values())
      done({ error: 'Simulation unavailable. Open the website in a browser with storage enabled.' })
    pending.clear()
  }
  worker.onerror = close
  function call(body: SimRequest) {
    return new Promise<SimReply>((resolve, reject) => {
      const id = ++serial
      pending.set(id, (reply) => (reply.error ? reject(Error(reply.error)) : resolve(reply)))
      worker.postMessage({ id, token, body })
    })
  }
  return { call, close }
}
export async function roster(code: string) {
  const client = connect('')
  try {
    return (await client.call({ op: 'roster', code })).roster ?? []
  } finally {
    client.close()
  }
}
export async function simulate(start: RequestData, display = false, recover?: string) {
  const storage = display ? localStorage : sessionStorage,
    key = display ? screenKey : seatKey
  // In the simulation, losing a tab must not strand a whole game. Only a
  // browser that already has the controller's saved token can restore it.
  const savedSeat = seatKey + ':' + start.code + ':'
  const token =
    start.op !== 'sync'
      ? uniqueId()
      : recover && !display
        ? localStorage.getItem(savedSeat + recover)
        : storage.getItem(key + ':' + start.code)
  if (!token) throw Error('Reopen the original simulation tab or join a new party.')
  const client = connect(token)
  try {
    const initial = await client.call(start)
    const snapshot = initial.snapshot!,
      code = snapshot.game.code
    storage.setItem(key + ':' + code, token)
    storage.setItem(key, code)
    if (!display) localStorage.setItem(savedSeat + snapshot.me, token)
    const channel = new BroadcastChannel('qc:changes:' + code)
    if (initial.changed) channel.postMessage(code)
    async function request(body: RequestData) {
      const result = await client.call({ ...body, code })
      if (result.changed) channel.postMessage(code)
      return result.snapshot!
    }
    const session: Session = {
      demo: true,
      simulated: true,
      sync: () => request({ op: 'sync' }),
      send: (action) => request({ op: 'act', action }),
      async add() {
        throw Error('Use a controller tab to join.')
      },
      async leave() {
        await request({ op: 'leave' })
        if (display)
          for (const item of Object.keys(localStorage)) {
            if (item.startsWith(seatKey + ':' + code + ':')) localStorage.removeItem(item)
          }
        storage.removeItem(key + ':' + code)
        if (storage.getItem(key) === code) storage.removeItem(key)
      },
      listen(refresh) {
        channel.onmessage = refresh
        return () => {
          channel.close()
          client.close()
        }
      },
    }
    return { snapshot, session }
  } catch (error) {
    client.close()
    if ((error as Error).message === 'Room unavailable' && storage.getItem(key) === start.code)
      storage.removeItem(key)
    throw error
  }
}
