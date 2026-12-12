/**
 * QA click-through: real browser against the live dev server with real pipeline content.
 * Part A (fresh user): register → onboarding → library empty state (correct: nothing has
 *   matched a brand-new user's interests yet).
 * Part B (existing QA user with real matches): library → summary reader → knowledge
 *   browse + semantic search → settings.
 */
import { chromium } from 'playwright'

const BASE = 'http://localhost:3000'
const results = []
const step = async (name, fn) => {
  try {
    await fn()
    results.push(`PASS ${name}`)
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message}`)
    throw error
  }
}

const browser = await chromium.launch()

// ── Part A: fresh user ──────────────────────────────────────────────────────
{
  const page = await browser.newPage()
  const email = `qa-ui-${Date.now()}@example.com`
  await step('register', async () => {
    await page.goto(`${BASE}/register`)
    await page.fill('input[type="email"]', email)
    await page.fill('input[type="password"]', 'qa-test-password-123')
    await page.click('button[type="submit"]')
    await page.waitForURL(/dashboard|onboarding|episodes/, { timeout: 20000 })
  })
  await step('onboarding: pick interest and start monitoring', async () => {
    await page.goto(`${BASE}/onboarding`)
    await page.waitForLoadState('networkidle')
    await page.click('button:has-text("sleep and circadian rhythm")')
    await page.click('button:has-text("Start monitoring")')
    await page.waitForURL(/episodes/, { timeout: 20000 })
  })
  await step('library renders the new-user empty state', async () => {
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!body.includes('No episodes queued yet')) throw new Error('empty-state message missing')
  })
  await page.close()
}

// ── Part B: existing user with real pipeline content ───────────────────────
{
  const page = await browser.newPage()
  await step('login as QA user with real matches', async () => {
    await page.goto(`${BASE}/login`)
    await page.fill('input[type="email"]', 'qa-1787867866276@example.com')
    await page.fill('input[type="password"]', 'qa-test-password-123')
    await page.click('button[type="submit"]')
    await page.waitForURL(/dashboard|episodes/, { timeout: 20000 })
  })
  await step('library shows real matched episode', async () => {
    await page.goto(`${BASE}/episodes`)
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!body.includes('Timing Light')) throw new Error('library does not show the real Huberman episode')
  })
  await step('summary reader shows real LLM summary', async () => {
    await page.goto(`${BASE}/episodes`)
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!body.includes('Timing Light')) throw new Error('library does not show the real Huberman episode')
    await page.click('a:has-text("Read the summary")')
    await page.waitForURL(/summaries\//, { timeout: 20000 })
    await page.waitForLoadState('networkidle')
    const reader = await page.textContent('body')
    if (!reader.includes('circadian') && !reader.includes('morning sunlight')) {
      throw new Error('summary reader does not show real summary content')
    }
  })
  await step('knowledge browse shows insights', async () => {
    await page.goto(`${BASE}/knowledge`)
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!body.includes('circadian') && !body.includes('light')) throw new Error('knowledge browse shows no insights')
  })
  await step('knowledge semantic search', async () => {
    const box = page.locator('input[type="search"], input[name="q"], input[placeholder*="earch"]').first()
    await box.fill('morning light circadian')
    await box.press('Enter')
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!body.includes('morning')) throw new Error('search results missing relevant insight')
  })
  await step('settings loads', async () => {
    await page.goto(`${BASE}/settings`)
    await page.waitForLoadState('networkidle')
    const body = await page.textContent('body')
    if (!/digest|email|settings/i.test(body)) throw new Error('settings page did not render')
  })
  await page.close()
}

await browser.close()
console.log(results.join('\n'))
console.log('ALL STEPS PASSED')
