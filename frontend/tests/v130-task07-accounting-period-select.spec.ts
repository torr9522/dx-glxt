import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task07'
const resourceName = 'E2E_TEST v130 period select'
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

async function chooseAll(cycle: Locator, mobile: boolean, values: string[]) {
  if (mobile) {
    await cycle.tap()
    await expect(cycle).toBeFocused()
  } else await cycle.click()
  for (const value of values) {
    await cycle.selectOption(value)
    await expect(cycle).toHaveValue(value)
  }
}

async function removeResource(page: Page) {
  const row = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
  if (!await row.count()) return
  if (!(await row.getAttribute('class'))?.includes('expanded')) await row.locator('.accounting-resource-summary').click()
  page.once('dialog', (dialog) => dialog.accept())
  await row.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.accounting-resource-record').filter({ hasText: resourceName })).toHaveCount(0)
}

test.describe('v1.3.0 task 07 accounting billing-cycle select', () => {
  test('switches every fixed cycle directly in create and edit forms', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)
    await openAccounting(page, mobile)
    await removeResource(page)

    await page.getByRole('button', { name: '新增资源' }).first().click()
    let editor = page.getByRole('dialog', { name: '新增服务器资源' })
    await editor.getByLabel('资源名称 *').fill(resourceName)
    let cycle = editor.getByLabel('付款周期')
    await expect(cycle).toHaveJSProperty('tagName', 'SELECT')
    await expect(cycle.locator('option')).toHaveText(['未记录', '月付', '季付', '半年付', '年付', '一次性', '其他'])
    await chooseAll(cycle, mobile, ['年付', '月付', '季付', '半年付', '一次性', '其他'])
    await editor.getByRole('button', { name: '新增资源' }).click()

    let row = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
    await expect(row).toContainText('其他')
    await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    editor = page.getByRole('dialog', { name: /编辑资源/ })
    cycle = editor.getByLabel('付款周期')
    await expect(cycle).toHaveValue('其他')
    await chooseAll(cycle, mobile, ['年付', '月付', '季付', '半年付', '一次性', '其他', '年付'])
    await editor.getByRole('button', { name: '保存修改' }).click()

    row = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
    await expect(row).toContainText('年付')
    if (!(await row.getAttribute('class'))?.includes('expanded')) await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    editor = page.getByRole('dialog', { name: /编辑资源/ })
    await expect(editor.getByLabel('付款周期')).toHaveValue('年付')
    await editor.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-period-select.png` })
    await editor.getByRole('button', { name: '取消' }).click()

    await removeResource(page)
    expect(consoleErrors).toEqual([])
  })
})
