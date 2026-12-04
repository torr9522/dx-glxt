import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const labels = ['未记录', 'CNY', 'USD（美元）', 'HKD（港币）', 'JPY（日元）', 'EUR（欧元）', 'GBP（英镑）', 'SGD（新加坡元）', 'CAD（加拿大元）']
const values = ['', 'CNY', 'USD', 'HKD', 'JPY', 'EUR', 'GBP', 'SGD', 'CAD']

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

async function cleanup(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
    }
  }, prefix)
}

test('keeps currency values and other displays unchanged while localizing editor labels', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V139_TASK03_${Date.now()}`
  const name = `${prefix}_RESOURCE`
  const writes: Array<Record<string, unknown>> = []
  page.on('request', (request) => {
    if (/\/api\/accounting\/resources(?:\/[^/]+)?$/.test(new URL(request.url()).pathname) && ['POST', 'PUT'].includes(request.method())) {
      writes.push(request.postDataJSON() as Record<string, unknown>)
    }
  })

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await page.getByRole('button', { name: '新增资源' }).first().click()
    let dialog = page.getByRole('dialog', { name: '新增服务器资源' })
    const currency = dialog.getByLabel('货币')
    await expect(currency.locator('option')).toHaveText(labels)
    expect(await currency.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(values)
    await dialog.getByLabel('资源名称 *').fill(name)
    await dialog.getByLabel('购买金额').fill('10')
    await currency.selectOption('USD')
    await expect(currency.locator('option:checked')).toHaveText('USD（美元）')
    await expect(dialog.getByLabel('预估 CNY')).toHaveValue('66.63')
    await dialog.getByRole('button', { name: '新增资源' }).click()

    const row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await expect(row.locator('.resource-amount-summary > span')).toHaveText('10.00 USD')
    await expect(row.locator('.resource-amount-summary > small')).toHaveText('预估 CNY 66.63')
    await expect(row).not.toContainText('美元')
    expect(writes.at(-1)?.currency).toBe('USD')

    const stored = await page.evaluate(async (resourceName) => {
      const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
      return resources.find((resource: { name: string }) => resource.name === resourceName)
    }, name)
    expect(stored.currency).toBe('USD')
    expect(stored.estimated_cny).toBe('66.63')

    await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: `编辑资源：${name}` })
    await expect(dialog.getByLabel('货币')).toHaveValue('USD')
    await expect(dialog.getByLabel('货币').locator('option:checked')).toHaveText('USD（美元）')
    await dialog.getByLabel('货币').selectOption('CNY')
    await expect(dialog.getByLabel('货币').locator('option:checked')).toHaveText('CNY')
    await dialog.getByRole('button', { name: '取消' }).click()
  } finally {
    await cleanup(page, prefix)
  }
})
