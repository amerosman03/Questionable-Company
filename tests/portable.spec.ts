import { existsSync } from 'node:fs'
import { test, expect } from '@playwright/test'

const artifact = 'portable/Questionable-Company-demo.html'
test.skip(!existsSync(artifact), 'Build the single-file edition with npm run build:demo first')
test('the single HTML file opens the demo, rolls and resumes without a network connection', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (request) => requests.push(request.url()))
  // Supply only the document. Offline mode prevents loading any other resources.
  const url = 'http://127.0.0.1:4173/standalone-demo.html'
  await page.route(url, (route) => route.fulfill({ path: artifact, contentType: 'text/html' }))
  await context.setOffline(true)
  await page.goto(url)
  const tap = (name: string) =>
    page.getByRole('button', { name, exact: true }).tap({ timeout: 7000 })
  expect(
    await page.locator('.brand img').evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBeGreaterThan(100)
  await tap('Create Online Expedition')
  await expect(page.getByText('Online play isn’t connected')).toBeVisible()
  await tap('Close')
  await tap('Demo Mode')
  await tap('Start Expedition')
  await tap('Roll die')
  await tap('Keep roll')
  await tap('Pass')
  await tap('Pass')
  await expect(page.locator('.region').first()).toHaveCSS(
    'background-image',
    /^url\(["']?data:image\/webp/,
  )
  await tap('Expedition menu')
  await tap('Main menu · Keep session')
  await tap('Demo Mode')
  await tap('Resume expedition')
  await expect(page.locator('.party button')).toHaveCount(3)
  expect(errors).toEqual([])
  expect(requests.filter((r) => r.startsWith('http'))).toEqual([url])
})
