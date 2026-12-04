import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v127-accounting-form'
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

test.describe('accounting resource form dates, currency and estimated CNY', () => {
  test('supports typed and picked dates with fixed currency and automatic estimated CNY', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const suffix = mobile ? 'mobile' : 'desktop'
    const name = `E2E_TEST 记账表单 ${suffix}`
    const updatedName = `${name} 已修改`
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('pageerror', (error) => pageErrors.push(error.message))

    await authenticate(page)
    await openAccounting(page, mobile)
    await page.getByRole('button', { name: '新增资源' }).first().click()
    let dialog = page.getByRole('dialog', { name: '新增服务器资源' })
    await dialog.getByLabel('资源名称 *').fill(name)

    const currency = dialog.getByLabel('货币')
    await expect(currency.locator('option')).toHaveText(['未记录', 'CNY', 'USD（美元）', 'HKD（港币）', 'JPY（日元）', 'EUR（欧元）', 'GBP（英镑）', 'SGD（新加坡元）', 'CAD（加拿大元）'])
    await currency.selectOption('CAD')
    await dialog.getByLabel('购买金额').fill('10.00')
    await expect(dialog.getByLabel('预估 CNY')).toHaveValue('46.71')
    await expect(dialog.getByText('固定汇率：1 CAD = 4.6707 CNY')).toBeVisible()
    await currency.selectOption('USD')
    await dialog.getByLabel('购买金额').fill('36.90')
    await expect(dialog.getByLabel('预估 CNY')).toHaveValue('245.86')
    await expect(dialog.getByLabel('预估 CNY')).toHaveAttribute('readonly', '')
    await expect(dialog.getByText('固定汇率：1 USD = 6.6628 CNY')).toBeVisible()
    await dialog.getByLabel('购买日期', { exact: true }).fill('2026-11-03')
    await dialog.getByLabel('到期日期', { exact: true }).fill('2027-11-03')

    await dialog.getByLabel('购买日期', { exact: true }).fill('2026-02-30')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog.getByText('购买日期必须是有效的 YYYY-MM-DD 日期')).toBeVisible()
    await dialog.getByLabel('购买日期', { exact: true }).fill('2026-11-03')

    const pickerButton = dialog.getByRole('button', { name: '选择到期日期' })
    await expect(pickerButton).toBeVisible()
    await pickerButton.click()
    await page.keyboard.press('Escape')
    const hiddenExpiryPicker = dialog.locator('.native-date-picker').nth(1)
    await hiddenExpiryPicker.evaluate((element) => {
      const input = element as HTMLInputElement
      input.value = '2027-12-04'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await expect(dialog.getByLabel('到期日期', { exact: true })).toHaveValue('2027-12-04')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog).toHaveCount(0)

    let record = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await expect(record).toBeVisible()
    await record.locator('.accounting-resource-summary').click()
    await expect(record.getByText('预估 CNY', { exact: true })).toBeVisible()
    await expect(record.getByText('预估人民币', { exact: true })).toHaveCount(0)
    await expect(record.locator('.resource-detail-grid').getByText('36.90 USD')).toBeVisible()
    await expect(record.locator('.resource-detail-grid').getByText('245.86 CNY')).toBeVisible()
    await expect(record.locator('.resource-detail-grid')).toContainText('2026-11-03')
    await expect(record.locator('.resource-detail-grid')).toContainText('2027-12-04')

    await record.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: /编辑资源/ })
    await expect(dialog.getByLabel('购买日期', { exact: true })).toHaveValue('2026-11-03')
    await expect(dialog.getByLabel('到期日期', { exact: true })).toHaveValue('2027-12-04')
    await expect(dialog.getByLabel('货币')).toHaveValue('USD')
    await expect(dialog.getByLabel('预估 CNY')).toHaveValue('245.86')
    await dialog.getByLabel('资源名称 *').fill(updatedName)
    await dialog.getByLabel('购买日期', { exact: true }).fill('2026-12-05')
    await dialog.getByLabel('到期日期', { exact: true }).fill('2028-01-06')
    await dialog.getByLabel('货币').selectOption('HKD')
    await expect(dialog.getByLabel('预估 CNY')).toHaveValue('31.37')
    await expect(dialog.getByText('固定汇率：1 HKD = 0.8501 CNY')).toBeVisible()
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog).toHaveCount(0)

    record = page.locator('.accounting-resource-record').filter({ hasText: updatedName }).first()
    if (!(await record.getAttribute('class'))?.includes('expanded')) {
      await record.locator('.accounting-resource-summary').click()
    }
    await expect(record.locator('.resource-detail-grid').getByText('36.90 HKD')).toBeVisible()
    await expect(record.locator('.resource-detail-grid').getByText('31.37 CNY')).toBeVisible()
    await expect(record.locator('.resource-detail-grid')).toContainText('2026-12-05')
    await expect(record.locator('.resource-detail-grid')).toContainText('2028-01-06')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-accounting-resource-detail.png`, fullPage: true })

    page.once('dialog', (confirmation) => confirmation.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.accounting-resource-record').filter({ hasText: updatedName })).toHaveCount(0)
    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
