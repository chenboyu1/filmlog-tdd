/**
 * E2E — the To Watch list in a real browser (E2E-11 … E2E-12).
 */
import type { Page } from 'puppeteer'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  click,
  closeBrowser,
  field,
  launchBrowser,
  openApp,
  PHONE,
  savedEntries,
  screenshotOnFailure,
  textContrast,
  waitForApp,
} from './support'

let page: Page | undefined
beforeAll(launchBrowser)
afterAll(closeBrowser)
afterEach(async (ctx) => {
  await screenshotOnFailure(page, ctx.task.name, ctx.task.result?.state === 'fail')
  await page?.browserContext().close()
  page = undefined
})

const SECTION = 'section[aria-label="To Watch"]'
const badge = (p: Page, id: string) => p.$eval(`[data-testid="${id}"]`, (e) => e.textContent?.trim())

async function planFilm(p: Page, query: string, result: string) {
  await click(p, 'Plan a film')
  await field(p, 'Find a film')
  await p.keyboard.type(query)
  await click(p, result)
  await p.waitForFunction(() => !document.querySelector('[role=dialog]'))
}

describe('To Watch', () => {
  it('E2E-11 plan a film, mark it as watched, and both survive a reload', async () => {
    const app = await openApp()
    page = app.page
    await planFilm(page, 'dark knight', 'The Dark Knight (2008)')
    await page.locator('::-p-aria([name="Mark The Dark Knight as watched"][role="button"])').wait()
    await page.reload()
    await waitForApp(page)
    expect(await badge(page, 'watchlist-badge')).toBe('1 To Watch')

    await click(page, 'Mark The Dark Knight as watched')
    await page.locator('::-p-aria([name="The Dark Knight"][role="heading"])').wait()
    await page.reload()
    await waitForApp(page)
    expect(await badge(page, 'watchlist-badge')).toBe('0 To Watch')
    expect(await badge(page, 'watched-badge')).toBe('1 Films Watched')
    expect((await savedEntries(page)).map((e) => e.imdb_id)).toEqual(['tt0468569'])
  })

  it('E2E-12 on a 390px phone nothing overflows and the text is readable', async () => {
    const app = await openApp({ viewport: PHONE })
    page = app.page
    await planFilm(page, 'shawshank', 'The Shawshank Redemption (1994)')
    await page.locator('::-p-aria([name="Mark The Shawshank Redemption as watched"][role="button"])').wait()

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const badges = await page.$$eval('header [data-testid$="-badge"]', (els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect()
        return { left: Math.floor(r.left), right: Math.ceil(r.right), height: Math.round(r.height) }
      }),
    )
    for (const b of badges) {
      expect(b.left).toBeGreaterThanOrEqual(0)
      expect(b.right).toBeLessThanOrEqual(PHONE.width)
      expect(b.height).toBeLessThan(50) // the label has not wrapped
    }
    const { measured } = await textContrast(page, SECTION)
    expect(measured.length).toBeGreaterThan(0)
    expect(measured.filter((t) => t.ratio < 4.5)).toEqual([])
  })
})
