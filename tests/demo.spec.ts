import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Game } from '../supabase/functions/_shared/model'
const state = (page: Page): Promise<Game> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('qc:practice:1')!).game)
const press = (button: Locator) => (process.env.QC_DEPLOYED_URL ? button.tap() : button.click())
const click = (page: Page, name: string) => press(page.getByRole('button', { name, exact: true }))
test('mobile menu, configuration, help and playable local lobby', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Questionable Company' })).toBeVisible()
  await page.locator('.brand img').evaluate((image: HTMLImageElement) => image.decode())
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await click(page, 'Create Online Expedition')
  await expect(page.getByText('Online play isn’t connected')).toBeVisible()
  await click(page, 'Close')
  await click(page, 'How to Play')
  await expect(page.getByText('Explorer’s code')).toBeAttached()
  await click(page, 'Close')
  await click(page, 'Demo Mode')
  await click(page, 'Add explorer')
  await page.getByPlaceholder('Enter your name').fill('Jo')
  await click(page, 'Save explorer')
  expect((await state(page)).players.at(-1)?.name).toBe('Jo')
  await click(page, 'Remove Jo')
  await page.locator('.lengths button').last().click()
  await page.getByRole('switch').click()
  await page.locator('.pack input').check()
  expect((await state(page)).settings).toMatchObject({
    length: 'Extended',
    brutal: false,
    packs: ['campfire_v1'],
  })
  await click(page, 'Start Expedition')
  await click(page, 'Inventory')
  await expect(page.getByText('Immunity', { exact: true })).toBeAttached()
  await click(page, 'Close')
  await click(page, 'Roll die')
  await click(page, 'Keep roll')
  await click(page, 'Pass')
  await click(page, 'Pass')
  await page.waitForTimeout(2400)
  const g = await state(page)
  const t = await page.locator('.tile.here').boundingBox(),
    map = await page.locator('.map').boundingBox()
  expect(t!.y + t!.height / 2).toBeGreaterThan(map!.y)
  expect(t!.y + t!.height / 2).toBeLessThan(map!.y + map!.height)
  await page.reload()
  await click(page, 'Demo Mode')
  await click(page, 'Resume expedition')
  expect((await state(page)).turn).toBe(g.turn)
})
test('complete demo via touch-sized controls, including results, wheel and rematch', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./')
  await click(page, 'Settings')
  await page.getByRole('switch', { name: 'Reduce motion' }).check()
  await click(page, 'Done')
  await click(page, 'Demo Mode')
  await click(page, 'Start Expedition')
  let finished = false
  for (let i = 0; i < 600; i++) {
    const g = await state(page)
    const action = async (name: string) => click(page, name)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    switch (g.phase) {
      case 'roll':
        await action('Roll die')
        break
      case 'reroll':
        await action('Re-roll')
        break
      case 'sabotage':
        await action('Sabotage')
        break
      case 'defend':
      case 'shield':
        await action('Immunity')
        break
      case 'fork':
        await press(page.locator('.forks button').last())
        break
      case 'talk':
      case 'result':
        await action('End turn')
        break
      case 'chain':
        await action(g.event?.more ? 'Next layer' : 'End turn')
        break
      case 'debate':
        await action('Vote again')
        break
      case 'trap':
        await action('Resolve trap')
        break
      case 'won':
        await action('Spin the wheel')
        if ((await state(page)).prize === undefined)
          await press(page.locator('.prizePick button').first())
        await expect(page.getByText(/Anyone may pass/)).toBeVisible()
        await action('Play again')
        expect((await state(page)).turn).toBe(1)
        finished = true
        break
      default:
        await press(page.locator('.answers button').first())
    }
    if (finished) break
  }
  expect(finished).toBe(true)
  expect(errors).toEqual([])
})
test('desktop hero and six explorers fit', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('./')
  await expect(page.locator('.brand img')).toHaveJSProperty('complete', true)
  await click(page, 'Demo Mode')
  for (const name of ['Jean', 'Jack', 'Mika']) {
    await click(page, 'Add explorer')
    await page.getByPlaceholder('Enter your name').fill(name)
    await click(page, 'Save explorer')
  }
  await click(page, 'Start Expedition')
  await expect(page.locator('.party button')).toHaveCount(6)
  await expect(page.locator('.pawn')).toHaveCount(6)
})

test('board art, expedition controls and invitation work at the deployment base', async ({
  page,
  baseURL,
}) => {
  const failed: string[] = []
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push(res.url())
  })
  await page.goto('./?join=123456')
  await expect(page.getByRole('dialog', { name: 'Join Expedition' })).toBeVisible()
  await click(page, 'Close')
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.actions')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const images = [
    'board',
    'menu',
    'mobile',
    'cast',
    'victory',
    'events',
    'emotion',
    'logo',
    'tokens',
    'stride-a',
    'stride-b',
  ]
  const base = baseURL!
  for (const asset of images) {
    const src = new URL('art/' + asset + '.webp', base).href
    expect(
      await page.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalHeight
      }, src),
    ).toBeGreaterThan(100)
  }
  expect(failed).toEqual([])
})

test('invalid duplicate explorer names show an error without changing the lobby', async ({
  page,
}) => {
  await page.goto('./')
  await click(page, 'Demo Mode')
  await click(page, 'Add explorer')
  await page.getByPlaceholder('Enter your name').fill('Alex')
  await click(page, 'Save explorer')
  await expect(page.getByRole('alert')).toHaveText('Name already taken')
  expect((await state(page)).players).toHaveLength(3)
  await page.getByPlaceholder('Enter your name').fill('Different explorer')
  await click(page, 'Save explorer')
  expect((await state(page)).players.at(-1)?.name).toBe('Different explorer')
})

test('a locally imported deck stays in the demo and is required to resume that save', async ({
  page,
}) => {
  const uploads: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') uploads.push(r.method())
  })
  const json = {
    pack_id: 'stock_private_v1',
    title: 'Local fixture',
    source_author: 'Gregory Stock',
    questions: Array.from({ length: 217 }, (_, i) => {
      const id = 'STOCK-' + String(i + 1).padStart(3, '0')
      return {
        id,
        source_number: i + 1,
        text: 'Local fixture ' + i + '?',
        follow_up_id: i < 50 ? id + '-F' : null,
        follow_up_text: i < 50 ? 'Test prompt?' : null,
      }
    }),
  }
  const load = async () => {
    await click(page, 'Settings')
    await page.getByText('Private deck · Demo only').click()
    await page.locator('input[type=file]').setInputFiles({
      name: 'fixture.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    })
    await expect(page.getByText(/217 questions ready/)).toBeVisible()
    await click(page, 'Done')
  }
  await page.goto('./')
  await load()
  await click(page, 'Demo Mode')
  await page.locator('.pack').filter({ hasText: 'Local fixture' }).locator('input').check()
  await click(page, 'Start Expedition')
  expect((await state(page)).settings.packs).toEqual(['stock_private_v1'])
  await page.reload()
  await click(page, 'Demo Mode')
  await click(page, 'Resume expedition')
  await expect(page.getByRole('alert')).toHaveText(/Reimport the private deck/)
  await click(page, 'Close')
  await load()
  await click(page, 'Demo Mode')
  await click(page, 'Resume expedition')
  await click(page, 'Expedition menu')
  await click(page, 'End and erase demo')
  expect(await page.evaluate(() => localStorage.getItem('qc:practice:1'))).toBeNull()
  expect(uploads).toEqual([])
})
