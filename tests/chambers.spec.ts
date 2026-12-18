import { expect, test, type Page } from '@playwright/test'
import { act, createRoom, join } from '../supabase/functions/_shared/engine'
import { tileAt } from '../supabase/functions/_shared/board'
import { type Event } from '../supabase/functions/_shared/config'
import { type Room } from '../supabase/functions/_shared/model'

// Start at known landings so that every type of encounter can be tested
// without relying on lucky rolls. No test commands are added to the game.
const code = '162534'
function landing(kind: Event, step: number) {
  const now = Date.now()
  let room = createRoom(code, 'screen', now, true)
  for (const [hero, id] of ['Ada', 'Tom'].entries()) room = join(room, { hero, id, name: id }, now)
  room.game.players.forEach((p) => (p.ready = true))
  room = act(room, 'screen', { id: 'start', type: 'start', step: 0 }, now, () => 0.999)
  const g = room.game
  g.step = step
  room.hidden = {}
  for (const p of g.players) {
    p.items.sabotage = 0
    p.items.reroll = 0
  }
  g.players[0].pos = kind === 'finish' ? g.finish - 1 : 2
  if (kind !== 'finish') {
    const target = tileAt(g.tiles, g.players[0], 3)
    target.event = 'ordinary'
    target.eye = kind === 'eye'
    if (kind === 'hidden' || kind === 'mirrors') room.hidden[target.id] = kind
    else if (kind === 'cross') g.players[1].pos = 3
    else if (kind !== 'eye') target.event = kind
  }
  room = act(room, 'Ada', { id: 'roll', type: 'roll', step }, now, () => 0)
  if (kind === 'trap') room.game.event!.trap = 3
  return room
}
async function seed(setup: Page, room: Room) {
  // A separate fixture tab writes the simulated save. The display only sees
  // the worker's public snapshot, just as it does for a user-created room.
  await setup.evaluate(
    (room) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('qc-party', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('rooms')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('rooms', 'readwrite')
          tx.objectStore('rooms').put(
            {
              room,
              revision: room.game.step,
              expires: Date.now() + 86400000,
              seats: { display: 'screen', first: 'Ada', second: 'Tom' },
            },
            room.game.code,
          )
          tx.oncomplete = () => {
            db.close()
            const changes = new BroadcastChannel('qc:changes:' + room.game.code)
            changes.postMessage(room.game.code)
            changes.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    room,
  )
}
test('public chambers, sealed choices, routes, trap defense, victory and replay', async ({
  context,
  page,
}) => {
  test.setTimeout(240000)
  await context.addInitScript(() =>
    localStorage.setItem('qc:settings', JSON.stringify({ reduced: true })),
  )
  const host = page,
    setup = await context.newPage(),
    a = await context.newPage(),
    b = await context.newPage()
  const faults: string[] = []
  for (const tab of [host, a, b]) tab.on('pageerror', (e) => faults.push(e.message))
  await setup.goto('./')
  await setup.evaluate((code) => localStorage.setItem('qc:screen:' + code, 'display'), code)
  await seed(setup, landing('ordinary', 100))
  await host.setViewportSize({ width: 1280, height: 720 })
  await host.goto('./?screen=' + code)
  for (const [i, p] of [a, b].entries()) {
    await p.addInitScript(({ code, key }) => sessionStorage.setItem('qc:controller:' + code, key), {
      code,
      key: i ? 'second' : 'first',
    })
    await p.goto('./?controller=' + code)
  }
  const time = { timeout: 12000 }
  const press = (p: Page, label: string) =>
    p.getByRole('button', { name: label, exact: true }).tap()
  let base = 100
  const show = async (kind: Event) => {
    const room = landing(kind, (base += 100))
    await seed(setup, room)
    for (const p of [host, a, b])
      await expect(p.locator('main')).toHaveAttribute('data-step', String(room.game.step), time)
    if (kind !== 'finish')
      await expect(host.locator('.tvScroll')).toBeInViewport({ ratio: 0.95, ...time })
  }
  const phase = (value: string) =>
    expect(host.locator('.tv')).toHaveAttribute('data-phase', value, time)
  const pick = async (p: Page, index = 0) => {
    const current = await p.locator('.controller').getAttribute('data-step')
    await p.locator('.answers button').nth(index).tap()
    await expect(p.locator('.controller[data-step="' + current + '"] .commands')).toHaveCount(
      0,
      time,
    )
  }
  await phase('talk')
  await expect(host.getByText(/answer out loud/i)).toBeVisible()
  await press(a, 'Continue')
  await phase('roll')
  await show('eye')
  await expect(a.locator('.commands')).toHaveCount(0)
  await pick(b)
  await expect(b.getByRole('status')).toContainText('Answer locked in')
  await phase('answer')
  await expect(host.locator('.reveal')).toHaveCount(0)
  await pick(a, 1)
  await phase('shield')
  await press(b, 'Immunity')
  await phase('result')
  await expect(host.locator('.effect')).toContainText('Blocked')
  for (const kind of ['cross', 'hall', 'mirrors', 'dispute'] as const) {
    await show(kind)
    if (kind === 'cross') {
      await expect(host.locator('.facing .hero')).toHaveCount(2)
      await expect(host.locator('.warning')).toContainText('No talking')
    }
    await pick(a)
    await expect(host.locator('.progress')).toContainText('1 / 2', time)
    await expect(host.locator('.answer')).toHaveCount(0)
    await pick(b)
    if (kind === 'hall' || kind === 'mirrors') {
      if (kind === 'hall') {
        await phase('forecast')
        await expect(host.locator('.answer')).toHaveCount(0)
      } else {
        await phase('debate')
        await expect(host.locator('.answer')).toHaveCount(2)
        await press(a, 'Vote again')
        await phase('revote')
      }
      await pick(a, 1)
      await pick(b)
    }
    await phase('result')
    await expect(host.locator('.answer')).toHaveCount(2)
    if (kind === 'mirrors') await expect(host.locator('.changed')).toHaveCount(1)
  }
  await show('hidden')
  const first = await host.locator('.prompt').innerText()
  await press(a, 'Next layer')
  await expect(host.locator('.prompt')).not.toHaveText(first, time)
  await show('altar')
  await expect(host.locator('.facing')).toContainText('Tom')
  await expect(host.locator('.prompt')).not.toContainText('{player}')
  await press(b, 'Pass')
  await phase('roll')
  await show('trap')
  await press(a, 'Resolve trap')
  await phase('target')
  await pick(a)
  await phase('shield')
  await press(b, 'Decline')
  await phase('result')
  await show('fork')
  await expect(host.locator('.forks button')).toHaveCount(2)
  await a.locator('.forks button').last().tap()
  await phase('result')
  await show('finish')
  await expect(host.locator('.wheel')).toBeVisible(time)
  await expect(host.getByRole('button', { name: 'Spin the wheel' })).toHaveCount(0)
  await press(a, 'Spin the wheel')
  await expect(host.locator('.wheel')).toHaveAttribute('style', /rotate\(1\d{3}/, time)
  await expect(a.locator('main')).toHaveAttribute('data-step', String(base + 2), time)
  if (await a.locator('.answers').isVisible()) await pick(a)
  await expect(host.locator('.rank .row')).toHaveCount(2)
  await expect(host.getByText('Play again')).toBeInViewport({ ratio: 0.999, ...time })
  await press(host, 'Play again')
  await phase('roll')
  await expect(host.locator('.standing')).toHaveCount(2)
  expect(faults).toEqual([])
})
