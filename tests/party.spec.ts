import { expect, test, type Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const mobile = (p: Page, name: string) => button(p, name).tap()
const time = { timeout: 20000 }
async function tv(page: Page) {
  await page.setViewportSize(
    process.env.QC_DEPLOYED_URL ? { width: 1024, height: 576 } : { width: 1920, height: 1080 },
  )
  await page.goto('./')
  await expect(page.locator('.actions button')).toHaveText(
    ['Host Party', 'Create Online Expedition', 'Join Expedition', 'Demo Mode'],
    time,
  )
  await button(page, 'Host Party').click()
  await expect(page.locator('.partyCode')).toHaveText(/^\d{6}$/, time)
  await expect(page.locator('.seat')).toHaveCount(6)
  await expect(page.locator('.occupied')).toHaveCount(0)
  await expect(button(page, 'Start Expedition')).toBeDisabled()
  await expect(page.locator('.scan svg')).toBeVisible()
  const url = await page.getByRole('link', { name: 'Open controller' }).getAttribute('href')
  expect(new URL(url!).searchParams.get('partyDemo')).toBe(
    await page.locator('.partyCode').innerText(),
  )
  return url!
}
async function seat(host: Page, index: number) {
  const [p] = await Promise.all([
    host.context().waitForEvent('page'),
    host.getByRole('link', { name: 'Open controller' }).click(),
  ])
  await p.setViewportSize({ width: 390, height: 844 })
  const name = ['River', 'Pine', 'Sage', 'Dawn', 'Tide', 'Reed'][index]
  await expect(p.getByText('Simulated controller')).toBeVisible(time)
  await p.getByPlaceholder('Enter your name').fill(name)
  await p.locator('.heroes button').nth(index).tap()
  await mobile(p, 'Join simulation')
  await expect(p.locator('.identity h1')).toHaveText(name, time)
  await expect(p.locator('.mapWrap')).toHaveCount(0)
  await mobile(p, 'I’m ready')
  await expect(host.locator('.occupied .green')).toHaveCount(index + 1, time)
  return p
}
test('two-controller party works in separate tabs with refresh, silent phones and TV decisions', async ({
  page,
  context,
  browserName,
}) => {
  test.setTimeout(180000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  await context.addInitScript(() => {
    if (!window.AudioContext) return
    const create = AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator = function () {
      document.documentElement.dataset.played = 'true'
      return create.call(this)
    }
  })
  await tv(page)
  if (browserName === 'chromium' && (await page.evaluate(() => document.fullscreenEnabled))) {
    await button(page, 'Enter fullscreen').click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await button(page, 'Exit fullscreen').click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  }
  await page.locator('.lengths button').last().click()
  await expect(page.locator('.lengths button').last()).toHaveAttribute('aria-pressed', 'true', time)
  await page.locator('.lengths button').first().click()
  await expect(page.locator('.lengths button').first()).toHaveAttribute(
    'aria-pressed',
    'true',
    time,
  )
  await page.getByRole('switch').click()
  await expect(page.getByRole('switch')).not.toBeChecked()
  await page.locator('.pack input').click()
  await expect(page.locator('.pack input')).toBeChecked()
  const one = await seat(page, 0)
  await expect(button(page, 'Start Expedition')).toBeDisabled()
  const two = await seat(page, 1)
  await expect(button(page, 'Start Expedition')).toBeEnabled()
  await button(page, 'Start Expedition').click()
  await expect(page.locator('.standing')).toHaveCount(2, time)
  const player = (await page.locator('.lead b').first().innerText()) === 'River' ? one : two
  const other = player === one ? two : one
  await expect(other.getByText('LOOK AT THE TV!')).toBeVisible(time)
  await expect(player.locator('.items>span')).toHaveCount(4, time)
  await mobile(player, 'Roll die')
  await expect(page.locator('.totem .die')).toBeVisible(time)
  await expect(page.locator('html')).toHaveAttribute('data-played', 'true')
  await mobile(player, 'Keep roll')
  await mobile(other, 'Sabotage')
  await expect(page.locator('.diceStage h2')).toHaveText('Sabotage!', time)
  for (const phone of [player, other])
    await expect(phone.locator('html')).not.toHaveAttribute('data-played', 'true')
  await mobile(player, 'Immunity')
  await expect(page.locator('.chronicle')).toContainText('Immunity', time)
  await expect.poll(() => page.locator('.tv').getAttribute('data-phase'), time).not.toBe('defend')
  const step = await page.locator('.tv').getAttribute('data-step')
  await Promise.all([page.reload(), player.reload()])
  await expect(page.locator('.tv')).toHaveAttribute('data-step', step!, time)
  await expect(player.locator('.controller')).toHaveAttribute('data-step', step!, time)
  await expect(page.locator('.standing')).toHaveCount(2)
  for (const p of [one, two]) {
    await expect(p.locator('.mapWrap')).toHaveCount(0)
    await expect(p.locator('html')).not.toHaveAttribute('data-played', 'true')
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(errors).toEqual([])
  await button(page, 'Expedition menu').click()
  await page.locator('.reopen summary').click()
  const [restored] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('.reopen a').first().click(),
  ])
  await expect(restored.locator('.controller')).toHaveAttribute('data-step', step!, time)
  await restored.close()
  await button(page, 'End party').click()
  await expect(other.locator('.title')).toBeVisible(time)
})
test('six explorers plus a display fit at 1080p and 4K', async ({ page }) => {
  test.setTimeout(240000)
  await tv(page)
  for (let i = 0; i < 6; i++) await seat(page, i)
  await expect(page.locator('.occupied')).toHaveCount(6)
  const fits = async (selectors: string[]) => {
    for (const [width, height] of [
      [1920, 1080],
      [3840, 2160],
    ]) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(
          () =>
            page.locator('.tv').evaluate((node) => Math.round(node.getBoundingClientRect().width)),
          time,
        )
        .toBe(width)
      for (const selector of selectors)
        await expect(page.locator(selector).last()).toBeInViewport({ ratio: 0.98 })
    }
  }
  await fits(['.launch', '.seat', '.rules .lengths button', '.pack', '.scan svg'])
  await button(page, 'Start Expedition').click()
  await expect(page.locator('.pawn')).toHaveCount(6, time)
  await expect(page.locator('.standing')).toHaveCount(6)
  await fits(['.standing', '.stage', '.tvMap', '.chronicle'])
})
