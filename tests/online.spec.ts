import { test, expect, type Page } from '@playwright/test'
import type { Game } from '../supabase/functions/_shared/model'

test.skip(!process.env.QC_LOCAL_URL, 'Requires a local Supabase stack with anonymous auth')
test('two isolated authenticated browsers synchronize through the local Edge Function', async ({
  browser,
}) => {
  const origin = process.env.QC_LOCAL_URL!
  expect(origin).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):/)
  const host = await browser.newPage(),
    guest = await browser.newPage()
  const last = new Map<Page, Game>(),
    ids = new Map<Page, string>()
  const errors: string[] = []
  let changes = 0
  for (const page of [host, guest]) {
    page.on('websocket', (socket) =>
      socket.on('framereceived', (frame) => {
        if (
          String(frame.payload).includes('postgres_changes') &&
          String(frame.payload).includes('qc_changes')
        )
          changes++
      }),
    )
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('response', async (res) => {
      if (!res.url().endsWith('/functions/v1/game') || res.request().method() !== 'POST') return
      const data = await res.json().catch(() => null)
      if (data?.error) console.warn('Game API:', data.error)
      if (data?.game) {
        const g = data.game as Game
        if ('hidden' in g || 'first' in g || 'votes' in g) errors.push('Leaked private state')
        if (!ids.has(page))
          ids.set(page, g.players.find((p) => p.name === (page === host ? 'Lou' : 'Kit'))!.id)
        if (g.step >= (last.get(page)?.step ?? 0)) last.set(page, g)
      }
    })
    await page.goto(origin)
  }
  const button = (p: Page, name: string) =>
    p.getByRole('button', { name, exact: true }).click({ timeout: 12000 })
  await button(host, 'Create Online Expedition')
  await host.getByPlaceholder('Enter your name').fill('Lou')
  await button(host, 'Create room')
  await expect(host.locator('.room b')).toBeVisible({ timeout: 12000 })
  const code = await host.locator('.room b').innerText()
  await guest.goto(origin + '/?join=' + code)
  await guest.getByPlaceholder('Enter your name').fill('Kit')
  await guest.locator('.heroes button').nth(1).click()
  await button(guest, 'Join room')
  await expect(guest.locator('.room b')).toHaveText(code)
  await expect(host.getByText('Kit', { exact: true })).toBeVisible({ timeout: 9000 })
  await button(guest, 'I’m ready')
  await button(host, 'I’m ready')
  await button(host, 'Start Expedition')
  for (const page of [host, guest])
    await expect(page.locator('.party')).toBeVisible({ timeout: 10000 })
  const first = last.get(host)!.active === ids.get(host) ? host : guest,
    other = first === host ? guest : host
  await button(first, 'Roll die')
  await expect(other.locator('.die')).toBeVisible({ timeout: 9000 })
  expect(last.get(first)!.roll).toEqual(last.get(other)!.roll)
  await button(first, 'Keep roll')
  await button(other, 'Sabotage')
  await button(first, 'Immunity')
  await expect.poll(() => last.get(other)?.players[0].pos, { timeout: 10000 }).toBeGreaterThan(0)
  expect(last.get(other)!.players[0].pos).toBe(last.get(first)!.players[0].pos)
  await guest.reload()
  await button(guest, 'Rejoin ' + code)
  await expect(guest.locator('.party')).toBeVisible({ timeout: 12000 })
  expect(last.get(guest)?.players.map((p) => p.id)).toEqual(
    last.get(host)?.players.map((p) => p.id),
  )
  expect(changes).toBeGreaterThan(0)
  // Follow public turn state, then inspect both clients during the first sealed vote.
  const pages = [host, guest]
  let locked = false,
    shown = false
  for (let n = 0; n < 45 && !shown; n++) {
    const g = last.get(host)!
    const nextId = g.waiting[0] ?? g.active
    const next = pages.find((p) => ids.get(p) === nextId)!
    const choose = async (selector: string) =>
      next.locator(selector).first().click({ timeout: 10000 })
    switch (g.phase) {
      case 'roll':
        await button(next, 'Roll die')
        break
      case 'reroll':
        await button(next, 'Keep roll')
        break
      case 'sabotage':
        await button(next, 'Pass')
        break
      case 'shield':
      case 'defend':
        await button(next, 'Decline')
        break
      case 'fork':
        await choose('.forks button')
        break
      case 'target':
        await choose('.answers button')
        break
      case 'chain':
        await button(next, 'Pass')
        break
      case 'talk':
      case 'result':
        await button(next, 'End turn')
        break
      case 'trap':
        await button(next, 'Resolve trap')
        break
      case 'vote':
      case 'predict':
      case 'answer':
      case 'forecast':
        for (const page of pages) expect(last.get(page)!.event?.votes).toBeUndefined()
        if (g.phase === 'predict' || (g.phase === 'vote' && g.waiting.length > 1)) locked = true
        await choose('.answers button')
        break
      default:
        throw Error('Unexpected phase ' + g.phase)
    }
    for (const page of pages) {
      await expect
        .poll(
          () => {
            const s = last.get(page)!
            return s.step > g.step || s.waiting.length < g.waiting.length
          },
          { timeout: 10000 },
        )
        .toBe(true)
    }
    if (last.get(host)!.event?.votes) {
      expect(last.get(guest)!.event?.votes).toEqual(last.get(host)!.event?.votes)
      shown = true
    }
  }
  expect(locked && shown).toBe(true)
  expect(errors).toEqual([])
  await host.close()
  await guest.close()
})

test('six different anonymous sessions race for one Sabotage slot', async ({ browser }) => {
  const origin = process.env.QC_LOCAL_URL!
  expect(origin).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):/)
  const pages: Page[] = []
  const latest = new Map<Page, { revision: number; game: Game }>()
  for (let i = 0; i < 6; i++) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 750 },
      reducedMotion: 'reduce',
    })
    pages.push(page)
    page.on('response', async (res) => {
      if (
        !res.ok() ||
        !res.url().endsWith('/functions/v1/game') ||
        res.request().method() !== 'POST'
      )
        return
      const info = await res.json().catch(() => null)
      if (info?.game && info.revision > (latest.get(page)?.revision ?? 0)) latest.set(page, info)
    })
  }
  const [host, ...others] = pages
  const click = (page: Page, name: string) =>
    page.getByRole('button', { name, exact: true }).click({ timeout: 16000 })
  const profile = async (page: Page, i: number) => {
    await page.getByPlaceholder('Enter your name').fill('Friend ' + i)
    await page.locator('.heroes button').nth(i).click()
    await click(page, i === 0 ? 'Create room' : 'Join room')
    await expect(page.locator('.room b')).toBeVisible({ timeout: 15000 })
  }
  await host.goto(origin)
  await click(host, 'Create Online Expedition')
  await profile(host, 0)
  const code = await host.locator('.room b').innerText()
  await Promise.all(
    others.map(async (page, i) => {
      await page.goto(origin + '/?join=' + code)
      await profile(page, i + 1)
    }),
  )
  await expect(host.locator('.member')).toHaveCount(6, { timeout: 12000 })
  await Promise.all(pages.map((page) => click(page, 'I’m ready')))
  await click(host, 'Start Expedition')
  await Promise.all(
    pages.map((page) => expect(page.locator('.party button')).toHaveCount(6, { timeout: 14000 })),
  )
  const actors = pages.filter(
    (page) => latest.get(page)?.game.players[0].name === 'Friend ' + pages.indexOf(page),
  )
  expect(actors).toHaveLength(1)
  const roller = actors[0]
  await click(roller, 'Roll die')
  await click(roller, 'Keep roll')
  const rivals = pages.filter((p) => p !== roller)
  await Promise.all(
    rivals.map((page) =>
      expect(page.getByRole('button', { name: 'Sabotage', exact: true })).toBeVisible({
        timeout: 8000,
      }),
    ),
  )
  // Send from every still-open window. A losing client may have already received the new state.
  await Promise.all(
    rivals.map((page) =>
      page.evaluate(() => {
        const button = Array.from(document.querySelectorAll('button')).find(
          (el) => el.textContent === 'Sabotage',
        )
        button?.click()
      }),
    ),
  )
  await expect(roller.getByRole('button', { name: 'Immunity', exact: true })).toBeVisible({
    timeout: 9000,
  })
  await click(roller, 'Immunity')
  await expect
    .poll(() => pages.filter((page) => latest.get(page)!.game.players[0].pos > 0).length, {
      timeout: 15000,
    })
    .toBe(6)
  const outcomes = pages.map((page) => latest.get(page)!.game)
  for (const game of outcomes) {
    expect(game.players.filter((p) => p.items.sabotage === 0)).toHaveLength(1)
    expect(game.players[0].items.shield).toBe(0)
    expect(game.players.map((p) => p.pos)).toEqual(outcomes[0].players.map((p) => p.pos))
    expect(game.attacker).toBe(outcomes[0].attacker)
  }
  await Promise.all(pages.map((page) => page.close()))
})

test('a dedicated TV and two independently authenticated controllers reconnect, roll and defend', async ({
  browser,
}) => {
  const origin = process.env.QC_LOCAL_URL!
  expect(origin).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):/)
  const host = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
    guests = await Promise.all(
      [0, 1].map(() => browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })),
    )
  const views: Game[] = [],
    errors: string[] = []
  const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
  host.on('response', async (r) => {
    if (!r.url().endsWith('/functions/v1/game') || r.request().method() !== 'POST') return
    const result = await r.json().catch(() => undefined)
    if (result?.game) views.push(result.game)
    if (result?.error) errors.push(result.error)
  })
  for (const page of [host, ...guests]) page.on('pageerror', (e) => errors.push(e.message))
  await host.goto(origin)
  await button(host, 'Host Party')
  await expect(host.locator('.partyCode')).toBeVisible({ timeout: 15000 })
  const code = await host.locator('.partyCode').innerText()
  const invite = new URL(host.url())
  invite.search = '?join=' + code
  await expect(host.locator('.occupied')).toHaveCount(0)
  for (const [index, guest] of guests.entries()) {
    await guest.goto(invite.href)
    await guest.getByPlaceholder('Enter your name').fill(['River', 'Pine'][index])
    await guest.locator('.heroes button').nth(index).click()
    await button(guest, 'Join room')
    await button(guest, 'I’m ready')
  }
  await expect(host.locator('.occupied .green')).toHaveCount(2, { timeout: 15000 })
  await button(host, 'Start Expedition')
  await expect(host.locator('.standing')).toHaveCount(2, { timeout: 10000 })
  const first = views.at(-1)!.players[0].name === 'River' ? 0 : 1
  const player = guests[first],
    rival = guests[1 - first]
  await Promise.all([host.reload(), player.reload()])
  await expect(host.locator('.standing')).toHaveCount(2, { timeout: 15000 })
  await expect(rival.getByText('LOOK AT THE TV!')).toBeVisible({ timeout: 12000 })
  await button(player, 'Roll die')
  await expect(host.locator('.totem .die')).toBeVisible({ timeout: 10000 })
  await button(player, 'Keep roll')
  await button(rival, 'Sabotage')
  await button(player, 'Immunity')
  await expect.poll(() => views.at(-1)?.players[0].pos, { timeout: 15000 }).toBeGreaterThan(0)
  const id = views[0].host
  for (const g of views) {
    expect(g.host).toBe(id)
    expect(g.party).toBe(true)
    expect(g.players.some((p) => p.id === id)).toBe(false)
    for (const field of ['hidden', 'votes', 'first', 'followups', 'seen', 'actions'])
      expect(g).not.toHaveProperty(field)
  }
  for (const guest of guests) await expect(guest.locator('.mapWrap')).toHaveCount(0)
  expect(errors).toEqual([])
  await button(host, 'Expedition menu')
  await button(host, 'End party')
  await expect(host.locator('.title')).toBeVisible({ timeout: 10000 })
  for (const p of [host, ...guests]) await p.close()
})
