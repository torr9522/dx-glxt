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

async function createFixture(page: Page, values: Record<string, string>) {
  await page.evaluate(async (body) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const response = await fetch('/api/accounting/resources', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`fixture create failed: ${response.status}`)
  }, values)
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`resource cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`merchant cleanup failed: ${response.status}`)
    }
  }, prefix)
}

function fixtureRow(page: Page, name: string) {
  return page.locator('.accounting-resource-record').filter({ hasText: name }).first()
}

async function expectMerchantFirst(row: ReturnType<typeof fixtureRow>, merchant: string, account: string) {
  const cells = row.locator('.accounting-resource-summary > span')
  await expect(cells.nth(0).locator('strong')).toHaveText(merchant)
  await expect(cells.nth(0).locator('small')).toHaveText(account)
  await expect(cells.nth(0)).toHaveClass(/resource-merchant-summary/)
  const style = await cells.nth(0).locator('strong').evaluate((element) => {
    const computed = getComputedStyle(element)
    return { color: computed.color, fontWeight: computed.fontWeight }
  })
  expect(style.color).toBe('rgb(17, 24, 39)')
  expect(Number(style.fontWeight)).toBeGreaterThanOrEqual(700)
}

test('uses merchant and login account as the first column in both resource views and grouping modes', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V138_TASK03_${Date.now()}`
  const merchant = `${prefix}_MERCHANT_WITH_A_LONG_NAME`
  const account = `${prefix.toLowerCase()}-long-account@example.test`
  const overviewName = `${prefix}_OVERVIEW`
  const expiredName = `${prefix}_EXPIRED`

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await createFixture(page, { name: overviewName, merchant_name: merchant, account, expires_on: '2099-12-31' })
    await createFixture(page, { name: expiredName, merchant_name: merchant, account, expires_on: '2000-01-01' })
    await page.reload()

    await expect(page.locator('.accounting-table-head > span')).toHaveText(['商家', '资源名称', '付款周期', '金额', '到期状态', '操作'])
    await expectMerchantFirst(fixtureRow(page, overviewName), merchant, account)
    await page.getByLabel('搜索服务器资源').fill(account)
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(fixtureRow(page, overviewName)).toBeVisible()

    await page.getByRole('button', { name: '按商家' }).click()
    const merchantGroup = page.locator('.accounting-merchant-groups > section').filter({ hasText: merchant })
    await merchantGroup.locator('> button').click()
    await expectMerchantFirst(fixtureRow(page, overviewName), merchant, account)

    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await page.getByRole('button', { name: '按服务器' }).click()
    await expect(page.locator('.accounting-table-head > span')).toHaveText(['商家', '资源名称', '付款周期', '金额', '到期状态', '操作'])
    await expectMerchantFirst(fixtureRow(page, expiredName), merchant, account)
  } finally {
    await cleanupFixtures(page, prefix)
  }
})
