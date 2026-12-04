import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { shiftCalendarMonths, validBusinessDate } from '../src/accountingDates'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task09'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByText('载入明确标记为 DEMO').click()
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

async function deleteResource(page: Page, name: string) {
  const row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
  if (!await row.count()) return
  if (!(await row.getAttribute('class'))?.includes('expanded')) await row.locator('.accounting-resource-summary').click()
  page.once('dialog', (dialog) => dialog.accept())
  await row.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.accounting-resource-record').filter({ hasText: name })).toHaveCount(0)
}

test.describe('v1.3.0 task 09 accounting soft date binding', () => {
  test('uses calendar-month clamping for every periodic cycle', () => {
    expect(validBusinessDate('2024-02-29')).toBe(true)
    expect(validBusinessDate('2026-02-29')).toBe(false)
    expect(shiftCalendarMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(shiftCalendarMonths('2024-01-31', 1)).toBe('2024-02-29')
    expect(shiftCalendarMonths('2026-11-30', 3)).toBe('2027-02-28')
    expect(shiftCalendarMonths('2026-08-31', 6)).toBe('2027-02-28')
    expect(shiftCalendarMonths('2024-02-29', 12)).toBe('2025-02-28')
    expect(shiftCalendarMonths('2026-01-31', -1)).toBe('2025-12-31')
  })

  test('calculates once, follows the last user-edited anchor, and preserves manual dates', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const name = `E2E_TEST 日期软绑定 ${mobile ? 'mobile' : 'desktop'}`
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)
    await openAccounting(page, mobile)
    await deleteResource(page, name)

    await page.getByRole('button', { name: '新增资源' }).first().click()
    let dialog = page.getByRole('dialog', { name: '新增服务器资源' })
    await dialog.getByLabel('资源名称 *').fill(name)
    const cycle = dialog.getByLabel('付款周期')
    const purchase = dialog.getByLabel('购买日期', { exact: true })
    const expiry = dialog.getByLabel('到期日期', { exact: true })

    await cycle.selectOption('月付')
    await expect(purchase).toHaveValue('')
    await expect(expiry).toHaveValue('')
    await purchase.fill('2026-01-31')
    await expect(expiry).toHaveValue('2026-02-28')

    await expiry.fill('2026-03-05')
    await expect(purchase).toHaveValue('2026-01-31')
    await purchase.fill('2026-02-02')
    await expect(expiry).toHaveValue('2026-03-05')
    await cycle.selectOption('年付')
    await expect(purchase).toHaveValue('2026-02-02')
    await expect(expiry).toHaveValue('2027-02-02')

    await expiry.fill('2024-02-29')
    await cycle.selectOption('季付')
    await expect(purchase).toHaveValue('2023-11-29')
    await cycle.selectOption('年付')
    await expect(purchase).toHaveValue('2023-02-28')

    await purchase.fill('2026-08-31')
    await cycle.selectOption('半年付')
    await expect(expiry).toHaveValue('2027-02-28')

    await cycle.selectOption('一次性')
    await purchase.fill('2026-04-10')
    await expect(expiry).toHaveValue('2027-02-28')
    await expiry.fill('')
    await expect(purchase).toHaveValue('2026-04-10')
    await cycle.selectOption('其他')
    await expect(purchase).toHaveValue('2026-04-10')
    await expect(expiry).toHaveValue('')

    await cycle.selectOption('年付')
    await expect(expiry).toHaveValue('2027-04-10')
    await expiry.fill('2027-04-15')
    await expect(purchase).toHaveValue('2026-04-10')
    await dialog.getByRole('button', { name: '新增资源' }).click()

    let row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: /编辑资源/ })
    await expect(dialog.getByLabel('付款周期')).toHaveValue('年付')
    await expect(dialog.getByLabel('购买日期', { exact: true })).toHaveValue('2026-04-10')
    await expect(dialog.getByLabel('到期日期', { exact: true })).toHaveValue('2027-04-15')
    await dialog.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-soft-date-binding.png` })
    await dialog.getByRole('button', { name: '取消' }).click()

    await deleteResource(page, name)
    expect(consoleErrors).toEqual([])
  })
})
