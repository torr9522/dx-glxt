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

async function cleanup(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      await fetch(`/api/accounting/merchants/${merchant.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
    }
  }, prefix)
}

async function expectFirstRowOrder(page: Page, dialog: Locator) {
  const firstFields = dialog.locator('.accounting-resource-form > section').first().locator('.form-grid > *')
  await expect(firstFields.nth(0)).toContainText('商家')
  await expect(firstFields.nth(1)).toContainText('资源名称 *')
  const merchantBox = await dialog.getByLabel('商家', { exact: true }).boundingBox()
  const nameBox = await dialog.getByLabel('资源名称 *').boundingBox()
  expect(merchantBox).not.toBeNull()
  expect(nameBox).not.toBeNull()
  if (merchantBox!.y === nameBox!.y) expect(merchantBox!.x).toBeLessThan(nameBox!.x)

  await dialog.getByLabel('商家', { exact: true }).focus()
  await expect(dialog.getByLabel('商家', { exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByLabel('资源名称 *')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByLabel('获取方式')).toBeFocused()
}

test('places merchant before resource name without changing create or edit payloads', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V139_TASK02_${Date.now()}`
  const resourceName = `${prefix}_RESOURCE`
  const updatedName = `${prefix}_UPDATED`
  const merchant = `${prefix}_MERCHANT`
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
    await expectFirstRowOrder(page, dialog)
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog.getByText('请填写资源名称')).toBeVisible()
    await dialog.getByLabel('商家', { exact: true }).fill('')
    await dialog.getByLabel('资源名称 *').fill(resourceName)
    await dialog.getByLabel('IP / 地址').fill('192.0.2.142')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    const row = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
    await expect(row).toBeVisible()
    expect(writes.at(-1)?.merchant_name).toBe('')
    expect(writes.at(-1)?.name).toBe(resourceName)

    await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: `编辑资源：${resourceName}` })
    await expectFirstRowOrder(page, dialog)
    await expect(dialog.getByLabel('资源名称 *')).toHaveValue(resourceName)
    await dialog.getByLabel('商家', { exact: true }).fill(merchant)
    await dialog.locator('.merchant-create-option').click()
    await dialog.getByLabel('资源名称 *').fill(updatedName)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(page.locator('.accounting-resource-record').filter({ hasText: updatedName })).toBeVisible()
    expect(writes.at(-1)?.merchant_name).toBe(merchant)
    expect(writes.at(-1)?.name).toBe(updatedName)
    expect(writes.at(-1)?.address).toBe('192.0.2.142')
  } finally {
    await cleanup(page, prefix)
  }
})
