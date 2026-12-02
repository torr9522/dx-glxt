import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(process.env.DX_GLXT_USERNAME || 'e2e_admin')
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function openAccounting(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
  else {
    const group = page.locator('.sidebar').getByRole('button', { name: '记账系统' })
    if (await group.getAttribute('aria-expanded') === 'false') await group.click()
    await page.locator('.sidebar').getByRole('link', { name: '资源总览' }).click()
  }
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

function shanghaiDateOffset(days: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const shifted = new Date(Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day) + days, 12))
  return shifted.toISOString().slice(0, 10)
}

async function createFixtures(page: Page, prefix: string) {
  await page.evaluate(async ({ fixturePrefix, dates }) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token }
    for (const fixture of [
      { name: `${fixturePrefix}_NORMAL`, expires_on: dates.normal },
      { name: `${fixturePrefix}_SEVEN`, expires_on: dates.seven },
      { name: `${fixturePrefix}_TODAY`, expires_on: dates.today },
      { name: `${fixturePrefix}_EXPIRED`, expires_on: dates.expired },
      { name: `${fixturePrefix}_UNRECORDED`, expires_on: null },
    ]) {
      const response = await fetch('/api/accounting/resources', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify(fixture),
      })
      if (!response.ok) throw new Error(`expiry fixture creation failed: ${response.status}`)
    }
  }, {
    fixturePrefix: prefix,
    dates: { normal: shanghaiDateOffset(8), seven: shanghaiDateOffset(7), today: shanghaiDateOffset(0), expired: shanghaiDateOffset(-1) },
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': auth.csrf_token },
      })
      if (!response.ok && response.status !== 404) throw new Error(`expiry fixture cleanup failed: ${response.status}`)
    }
  }, prefix)
}

test.describe('v1.3.8 task 01 expiry status text and colors', () => {
  let prefix = ''

  test.afterEach(async ({ page }) => {
    if (prefix) await cleanupFixtures(page, prefix)
    prefix = ''
  })

  test('uses Shanghai boundaries and stable status presentation without changing row behavior', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    prefix = `E2E_TEST_V138_TASK01_${Date.now()}`
    await authenticate(page)
    await openAccounting(page, mobile)
    await createFixtures(page, prefix)

    const expected = [
      ['NORMAL', 'future', '正常', shanghaiDateOffset(8)],
      ['SEVEN', 'within_7_days', '即将到期', shanghaiDateOffset(7)],
      ['TODAY', 'today', '即将到期', shanghaiDateOffset(0)],
      ['EXPIRED', 'expired', '已到期', shanghaiDateOffset(-1)],
      ['UNRECORDED', 'unrecorded', '未记录', '未记录日期'],
    ] as const
    const backgrounds = new Set<string>()

    for (const [suffix, status, label, dateLabel] of expected) {
      const row = page.locator('.accounting-resource-record').filter({ hasText: `${prefix}_${suffix}` })
      const display = row.locator('.accounting-expiry-display')
      const badge = display.locator('.expiry-status')
      await expect(row).toHaveCount(1)
      await expect(display).toHaveAttribute('data-expiration-status', status)
      await expect(badge).toHaveText(label)
      await expect(badge).toHaveClass(new RegExp(`expiry-${status}`))
      await expect(display.locator('small')).toHaveText(dateLabel)
      backgrounds.add(await badge.evaluate((element) => getComputedStyle(element).backgroundColor))
      const box = await badge.boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(70)
    }
    expect(backgrounds).toEqual(new Set(['rgb(239, 246, 255)']))

    const normal = page.locator('.accounting-resource-record').filter({ hasText: `${prefix}_NORMAL` })
    const before = await normal.locator('.accounting-resource-summary > *').count()
    await normal.locator('.accounting-resource-summary').click()
    await expect(normal.locator('.accounting-resource-detail')).toBeVisible()
    expect(await normal.locator('.accounting-resource-summary > *').count()).toBe(before)
  })
})
