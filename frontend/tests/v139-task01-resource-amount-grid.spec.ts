import { expect, test, type Locator, type Page } from '@playwright/test'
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

async function createFixture(page: Page, body: Record<string, string>) {
  await page.evaluate(async (payload) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const response = await fetch('/api/accounting/resources', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token },
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error(`fixture create failed: ${response.status}`)
  }, body)
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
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

async function expectAmount(row: Locator, firstLine: string, secondLine?: string) {
  const amount = row.locator('.resource-amount-summary')
  await expect(amount.locator(':scope > span')).toHaveText(firstLine)
  if (secondLine) await expect(amount.locator(':scope > small')).toHaveText(secondLine)
  else await expect(amount.locator(':scope > small')).toHaveCount(0)
}

async function expectGridAligned(page: Page, row: Locator) {
  const header = page.locator('.accounting-table-head > span')
  const cells = row.locator('.accounting-resource-summary > span')
  await expect(header).toHaveCount(6)
  await expect(cells).toHaveCount(5)
  const boxes = await Promise.all(Array.from({ length: 5 }, async (_, index) => ({
    header: await header.nth(index).boundingBox(),
    cell: await cells.nth(index).boundingBox(),
  })))
  for (const box of boxes) {
    expect(box.header).not.toBeNull()
    expect(box.cell).not.toBeNull()
    expect(Math.abs(box.header!.x - box.cell!.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.header!.width - box.cell!.width)).toBeLessThanOrEqual(1)
  }
  const action = await row.locator('.resource-quick-actions').boundingBox()
  const actionHeader = await header.nth(5).boundingBox()
  expect(action).not.toBeNull()
  expect(actionHeader).not.toBeNull()
  expect(Math.abs(action!.x - actionHeader!.x)).toBeLessThanOrEqual(1)
}

test('shares a six-column amount grid across active, expired and merchant views', async ({ page, context }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V139_TASK01_${Date.now()}`
  const merchant = `${prefix}_MERCHANT`
  const usdName = `${prefix}_USD_WITH_A_LONG_RESOURCE_NAME`
  const zeroName = `${prefix}_ZERO_IPV6`
  const missingName = `${prefix}_MISSING_DOMAIN`
  const expiredName = `${prefix}_JPY_EXPIRED`

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await createFixture(page, { name: usdName, merchant_name: merchant, address: '192.0.2.139', purchase_amount: '39.99', currency: 'USD', billing_cycle: '月付', expires_on: '2099-12-31' })
    await createFixture(page, { name: zeroName, merchant_name: merchant, address: '2001:db8:139::1', purchase_amount: '0', currency: 'CNY', billing_cycle: '年付', expires_on: '2099-12-31' })
    await createFixture(page, { name: missingName, merchant_name: merchant, address: 'amount.example.test', expires_on: '2099-12-31' })
    await createFixture(page, { name: expiredName, merchant_name: merchant, address: '198.51.100.139', purchase_amount: '1000', currency: 'JPY', expires_on: '2000-01-01' })
    await page.reload()

    await expect(page.locator('.accounting-table-head > span')).toHaveText(['商家', '资源名称', '付款周期', '金额', '到期状态', '操作'])
    await expectAmount(fixtureRow(page, usdName), '39.99 USD', '预估 CNY 266.45')
    await expectAmount(fixtureRow(page, zeroName), '0.00 CNY', '预估 CNY 0.00')
    await expectAmount(fixtureRow(page, missingName), '未记录')

    const copy = fixtureRow(page, usdName).locator('.resource-address-copy')
    await copy.click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('192.0.2.139')
    await expect(fixtureRow(page, usdName)).not.toHaveClass(/expanded/)
    await fixtureRow(page, usdName).locator('.accounting-resource-summary').click()
    await expect(fixtureRow(page, usdName)).toHaveClass(/expanded/)

    if (!mobile) {
      for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768]]) {
        await page.setViewportSize({ width, height })
        await expectGridAligned(page, fixtureRow(page, usdName))
      }
    }

    await page.getByRole('button', { name: '按商家' }).click()
    const group = page.locator('.accounting-merchant-groups > section').filter({ hasText: merchant })
    await group.locator('> button').click()
    await expectAmount(fixtureRow(page, usdName), '39.99 USD', '预估 CNY 266.45')

    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await page.getByRole('button', { name: '按服务器' }).click()
    await expectAmount(fixtureRow(page, expiredName), '1000.00 JPY', '预估 CNY 41.50')
  } finally {
    await cleanupFixtures(page, prefix)
  }
})
