import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { shiftCalendarMonths } from '../src/accountingDates'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task10'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function openAccounting(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
  else {
    const link = page.locator('.sidebar').getByRole('link', { name: '资源总览' })
    if (!await link.isVisible()) await page.locator('.sidebar').getByRole('button', { name: '记账系统' }).click()
    await link.click()
  }
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function openExpiredResources(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
  else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
  await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
}

async function createResource(page: Page, name: string, purchase: string, expiry: string, merchantName = '') {
  await page.getByRole('button', { name: '新增资源' }).first().click()
  const dialog = page.getByRole('dialog', { name: '新增服务器资源' })
  await dialog.getByLabel('资源名称 *').fill(name)
  await dialog.getByLabel('付款周期').selectOption('其他')
  if (purchase) await dialog.getByLabel('购买日期', { exact: true }).fill(purchase)
  if (expiry) await dialog.getByLabel('到期日期', { exact: true }).fill(expiry)
  if (merchantName) {
    await dialog.getByLabel('商家', { exact: true }).fill(merchantName)
    const createMerchant = dialog.locator('.merchant-create-option')
    if (await createMerchant.isVisible()) await createMerchant.click()
    await dialog.getByLabel('获取方式').fill('隔离测试')
    await dialog.getByLabel('IP / 地址').fill('192.0.2.210')
    await dialog.getByLabel('域名').fill('renewal.example.test')
    await dialog.getByLabel('购买金额').fill('36.90')
    await dialog.getByLabel('货币').selectOption('USD')
    await dialog.getByLabel('续费网站').fill('https://billing.example.test/renewal')
    await dialog.getByLabel('账号').fill('renewal-account')
    await dialog.locator('input[type="password"]').fill('E2E-renewal-password')
    await dialog.getByLabel('资源备注').fill('续期不得丢失的备注')
  }
  await dialog.getByRole('button', { name: '新增资源' }).click()
  await expect(dialog).toHaveCount(0)
}

async function deleteResource(page: Page, name: string) {
  await page.evaluate(async (targetName) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name === targetName)) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': auth.csrf_token },
      })
      if (!response.ok) throw new Error(`resource cleanup failed: ${response.status}`)
    }
  }, name)
  await page.reload()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
  await expect(page.locator('.accounting-resource-record').filter({ hasText: name })).toHaveCount(0)
}

async function deleteRenewalMerchant(page: Page, merchantName: string) {
  await page.evaluate(async (targetName) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name === targetName)) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': auth.csrf_token },
      })
      if (!response.ok) throw new Error(`merchant cleanup failed: ${response.status}`)
    }
  }, merchantName)
  await page.reload()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
  await expect.poll(async () => page.evaluate(async (targetName) => {
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    return merchants.filter((item: { name: string }) => item.name === targetName).length
  }, merchantName)).toBe(0)
}

test.describe('v1.3.0 task 10 resource renewal', () => {
  test('renews future, expired and undated resources without losing other fields', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const suffix = mobile ? 'mobile' : 'desktop'
    const futureName = `E2E_TEST 提前续期 ${suffix}`
    const expiredName = `E2E_TEST 过期续期 ${suffix}`
    const undatedName = `E2E_TEST 无日期续期 ${suffix}`
    const merchantName = `E2E_TEST Renewal Merchant ${suffix}`
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)
    await openAccounting(page, mobile)
    for (const name of [futureName, expiredName, undatedName]) await deleteResource(page, name)

    await createResource(page, futureName, '2098-12-26', '2099-12-26', merchantName)
    let row = page.locator('.accounting-resource-record').filter({ hasText: futureName }).first()
    await row.getByRole('button', { name: `续期 ${futureName}` }).click()
    let modal = page.getByRole('dialog', { name: `续期资源：${futureName}` })
    await expect(modal.getByText('36.90 USD')).toBeVisible()
    await expect(modal.getByText('245.86 CNY')).toBeVisible()
    const cycle = modal.getByLabel('本次续期周期')
    await expect(cycle.locator('option')).toHaveText(['月付', '季付', '半年付', '年付'])
    for (const value of ['月付', '季付', '半年付', '年付']) await cycle.selectOption(value)
    await expect(modal.getByText('未到期：从原到期日延长')).toBeVisible()
    await expect(modal.locator('.renewal-preview dd')).toHaveText(['2099-12-26', '2099-12-26', '2100-12-26'])
    await modal.getByRole('button', { name: '取消' }).click()

    row = page.locator('.accounting-resource-record').filter({ hasText: futureName }).first()
    await row.locator('.accounting-resource-summary').click()
    await expect(row.locator('.resource-detail-grid')).toContainText('2098-12-26')
    await expect(row.locator('.resource-detail-grid')).toContainText('2099-12-26')
    await row.getByRole('button', { name: '续期', exact: true }).click()
    modal = page.getByRole('dialog', { name: `续期资源：${futureName}` })
    await modal.getByLabel('本次续期周期').selectOption('年付')
    await modal.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-future-renewal-confirmation.png` })
    await modal.getByRole('button', { name: '确认续期' }).click()
    await expect(modal).toHaveCount(0)
    row = page.locator('.accounting-resource-record').filter({ hasText: futureName }).first()
    await row.locator('.accounting-resource-summary').click()
    await expect(row.locator('.resource-detail-grid')).toContainText('2099-12-26')
    await expect(row.locator('.resource-detail-grid')).toContainText('2100-12-26')
    await expect(row.locator('.resource-detail-grid')).toContainText('192.0.2.210')
    await expect(row.locator('.resource-detail-grid')).toContainText('renewal.example.test')
    await expect(row.locator('.resource-detail-grid')).toContainText('renewal-account')
    await expect(row).toContainText('续期不得丢失的备注')

    await createResource(page, expiredName, '1999-11-20', '2000-11-20')
    await openExpiredResources(page, mobile)
    row = page.locator('.accounting-resource-record').filter({ hasText: expiredName }).first()
    await row.getByRole('button', { name: `续期 ${expiredName}` }).click()
    modal = page.getByRole('dialog', { name: `续期资源：${expiredName}` })
    await modal.getByLabel('本次续期周期').selectOption('月付')
    await expect(modal.getByText(/已过期或无到期日/)).toBeVisible()
    let dates = await modal.locator('.renewal-preview dd').allTextContents()
    expect(dates[0]).toBe('2000-11-20')
    expect(dates[2]).toBe(shiftCalendarMonths(dates[1], 1))
    await modal.getByRole('button', { name: '确认续期' }).click()

    await openAccounting(page, mobile)
    await createResource(page, undatedName, '', '')
    row = page.locator('.accounting-resource-record').filter({ hasText: undatedName }).first()
    await row.getByRole('button', { name: `续期 ${undatedName}` }).click()
    modal = page.getByRole('dialog', { name: `续期资源：${undatedName}` })
    await modal.getByLabel('本次续期周期').selectOption('季付')
    await expect(modal.locator('.renewal-preview dd')).toHaveCount(3)
    dates = await modal.locator('.renewal-preview dd').allTextContents()
    expect(dates[0]).toBe('未记录')
    expect(dates[2]).toBe(shiftCalendarMonths(dates[1], 3))
    await modal.getByRole('button', { name: '确认续期' }).click()

    for (const name of [futureName, expiredName, undatedName]) await deleteResource(page, name)
    await deleteRenewalMerchant(page, merchantName)
    expect(consoleErrors).toEqual([])
  })
})
