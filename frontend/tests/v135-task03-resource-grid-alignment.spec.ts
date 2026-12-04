import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v135-task03-resource-grid-alignment'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    const username = process.env.DX_GLXT_USERNAME || 'e2e_admin'
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
    await page.getByLabel('用户名').fill(username)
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

async function createFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token }
    for (const [index, suffix] of ['ONE', 'TWO', 'THREE'].entries()) {
      const response = await fetch('/api/accounting/resources', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify({
          name: `${fixturePrefix}_${suffix}`,
          merchant_name: index === 1 ? `${fixturePrefix}_${'LONG_MERCHANT_'.repeat(4)}` : `${fixturePrefix}_MERCHANT`,
          billing_cycle: index === 2 ? '年付' : '月付',
          expires_on: '2030-12-31',
          account: index === 1 ? `${'long-account-'.repeat(5)}@example.test` : `account-${index}@example.test`,
          renewal_url: index === 1 ? `https://${'long-subdomain.'.repeat(4)}example.test/renew` : 'example.test',
        }),
      })
      if (!response.ok) throw new Error(`fixture create failed: ${response.status}`)
    }
  }, prefix)
  await page.reload()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers,
      })
      if (!response.ok && response.status !== 404) throw new Error(`resource cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers,
      })
      if (!response.ok && response.status !== 404) throw new Error(`merchant cleanup failed: ${response.status}`)
    }
  }, prefix)
}

function fixtureRows(page: Page, prefix: string) {
  return page.locator('.accounting-resource-record').filter({ hasText: prefix })
}

async function expectDesktopColumnsAligned(page: Page, prefix: string) {
  const header = page.locator('.accounting-table-head > span')
  const firstRow = fixtureRows(page, prefix).first()
  const cells = firstRow.locator('.accounting-resource-summary > span')
  await expect(header).toHaveCount(6)
  await expect(cells).toHaveCount(5)
  const headerBoxes = await Promise.all(Array.from({ length: 6 }, (_, index) => header.nth(index).boundingBox()))
  const cellBoxes = await Promise.all(Array.from({ length: 5 }, (_, index) => cells.nth(index).boundingBox()))
  const actionBox = await firstRow.locator('.resource-quick-actions').boundingBox()
  for (let index = 0; index < 5; index += 1) {
    expect(headerBoxes[index]).not.toBeNull()
    expect(cellBoxes[index]).not.toBeNull()
    expect(Math.abs(headerBoxes[index]!.x - cellBoxes[index]!.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(headerBoxes[index]!.width - cellBoxes[index]!.width)).toBeLessThanOrEqual(1)
  }
  expect(actionBox).not.toBeNull()
  expect(Math.abs(headerBoxes[5]!.x - actionBox!.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(headerBoxes[5]!.width - actionBox!.width)).toBeLessThanOrEqual(1)
}

test.describe('v1.3.5 task 03 accounting resource grid alignment', () => {
  let cleanupPrefix = ''

  test.afterEach(async ({ page }) => {
    if (!cleanupPrefix) return
    await cleanupFixtures(page, cleanupPrefix)
    cleanupPrefix = ''
  })

  test('shares header, row and action tracks across desktop, notebook and mobile', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    cleanupPrefix = `E2E_TEST_TASK03_${testInfo.project.name}_${Date.now()}`
    await authenticate(page)
    await openAccounting(page, mobile)
    await createFixtures(page, cleanupPrefix)
    const rows = fixtureRows(page, cleanupPrefix)
    await expect(rows).toHaveCount(3)

    if (mobile) {
      await expect(page.locator('.accounting-table-head')).toBeHidden()
      for (const row of await rows.all()) {
        expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      }
    } else {
      await expectDesktopColumnsAligned(page, cleanupPrefix)
      await page.setViewportSize({ width: 1024, height: 768 })
      await expectDesktopColumnsAligned(page, cleanupPrefix)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({
      path: `${evidenceDir}/${testInfo.project.name}-resource-grid-alignment.png`, fullPage: true,
    })
  })
})
