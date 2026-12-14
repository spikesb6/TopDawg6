/**
 * Browser UI stress against the Vite dev server.
 * Run: npm run stress:ui
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.PORTICO_URL ?? 'http://127.0.0.1:5173/'
const outDir = '/opt/cursor/artifacts'
fs.mkdirSync(outDir, { recursive: true })

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
page.setDefaultTimeout(20000)

const consoleErrors = []
page.on('pageerror', (err) => consoleErrors.push(err.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})

try {
  const t0 = Date.now()
  await page.goto(BASE, { waitUntil: 'networkidle' })
  record('landing loads', await page.getByText('Portico').first().isVisible(), `${Date.now() - t0}ms`)

  await page.getByRole('button', { name: 'Enter as landlord' }).click()
  await page.getByRole('heading', { name: 'Command center' }).waitFor()

  const loadBtn = page.getByRole('button', { name: 'Load stress dataset' })
  const tStress = Date.now()
  await loadBtn.click()
  await page.getByText('Stress dataset active').waitFor({ timeout: 30000 })
  const stressLoadMs = Date.now() - tStress
  record('stress dataset loads', stressLoadMs < 8000, `${stressLoadMs}ms`)

  const meta = await page.locator('.panel').filter({ hasText: 'Stress dataset active' }).innerText()
  record('stress meta visible', /\d+ tenants/.test(meta) && /payments/.test(meta), meta.replace(/\s+/g, ' ').slice(0, 140))

  const nav = page.locator('aside.sidebar nav.nav')
  async function openTab(label) {
    await nav.getByRole('button', { name: new RegExp(`^${label}`) }).click()
  }

  // Rapid tab thrash
  const tabs = [
    'Alerts & flow',
    'Rent ledger',
    'Payment patterns',
    'Rent & deposit',
    'Maintenance',
    'Upgrades',
    'Overview',
  ]
  const thrashStart = Date.now()
  for (let round = 0; round < 3; round++) {
    for (const tab of tabs) {
      await openTab(tab)
      await page.waitForTimeout(40)
    }
  }
  const thrashMs = Date.now() - thrashStart
  record('tab thrash 3×7', thrashMs < 15000, `${thrashMs}ms`)

  // Paginated rent ledger under load
  await openTab('Rent ledger')
  await page.getByRole('heading', { name: 'Rent ledger' }).waitFor()
  const rowCount = await page.locator('table.table tbody tr').count()
  record('rent page capped', rowCount > 0 && rowCount <= 25, `${rowCount} rows`)
  const nextBtn = page.getByRole('button', { name: 'Next' })
  if (await nextBtn.isEnabled()) {
    await nextBtn.click()
    record('rent pagination next', (await page.locator('table.table tbody tr').count()) > 0)
  } else {
    record('rent pagination next', false, 'Next disabled unexpectedly')
  }

  // Resolve a burst of alerts
  await openTab('Alerts & flow')
  await page.getByRole('heading', { name: 'Alerts & response' }).waitFor()
  const resolveButtons = page.locator('.alert-stack').getByRole('button', { name: 'Resolve' })
  const before = await resolveButtons.count()
  const resolveStart = Date.now()
  for (let i = 0; i < Math.min(10, before); i++) {
    await resolveButtons.first().click()
    await page.waitForTimeout(30)
  }
  record('resolve 10 alerts', true, `${Date.now() - resolveStart}ms · started with ${before}`)

  // Tenant path still works after stress
  await openTab('Overview')
  await page.getByRole('button', { name: 'Exit stress mode' }).click()
  await page.getByRole('button', { name: 'Leave desk' }).click()
  await page.getByRole('button', { name: 'Enter as tenant' }).click()
  await page.getByRole('heading', { name: /Welcome back/ }).waitFor()

  // Chatbot spam
  await page.getByRole('button', { name: 'Open chatbot' }).click()
  const input = page.getByLabel('Chat message')
  const chatStart = Date.now()
  for (const q of ['When is rent due?', 'How do I book amenities?', 'Where are documents?', 'report a leak', 'hi']) {
    await input.fill(q)
    await page.getByRole('button', { name: 'Send' }).click()
  }
  await page.waitForTimeout(200)
  const bubbles = await page.locator('.bubble').count()
  record('chatbot burst', bubbles >= 10, `${bubbles} bubbles · ${Date.now() - chatStart}ms`)

  await page.screenshot({ path: path.join(outDir, 'stress-tenant-after.png'), fullPage: false })
  await page.getByRole('button', { name: 'Leave portal' }).click()
  await page.getByRole('button', { name: 'Enter as landlord' }).click()
  await page.getByRole('button', { name: 'Load stress dataset' }).click()
  await page.getByText('Stress dataset active').waitFor({ timeout: 30000 })
  await page.screenshot({ path: path.join(outDir, 'stress-landlord-loaded.png'), fullPage: false })

  record('no page errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
} catch (err) {
  record('ui stress runner', false, (err && err.message) || String(err))
  await page.screenshot({ path: path.join(outDir, 'stress-failure.png'), fullPage: true }).catch(() => {})
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log('\n---')
console.log(`UI stress: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) {
  process.exit(1)
}
