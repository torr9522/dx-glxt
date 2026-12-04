import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v135-task01-server-configuration'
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

test.describe('v1.3.5 task 01 optional server configuration', () => {
  let cleanupPrefix = ''

  test.afterEach(async ({ page }) => {
    if (!cleanupPrefix) return
    await cleanupFixtures(page, cleanupPrefix)
    const residue = await page.evaluate(async (fixturePrefix) => {
      const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
      return resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix)).length
    }, cleanupPrefix)
    expect(residue).toBe(0)
    cleanupPrefix = ''
  })

  test('creates, edits, clears and omits empty server configuration fields', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const runId = `${testInfo.project.name}-${Date.now()}`
    cleanupPrefix = `E2E_TEST_SERVER_CONFIG_${runId}`
    const emptyName = `${cleanupPrefix}_EMPTY`
    const filledName = `${cleanupPrefix}_FILLED`
    const merchantName = `${cleanupPrefix}_MERCHANT`

    await authenticate(page)
    await openAccounting(page, mobile)
    await page.getByRole('button', { name: '新增资源' }).first().click()
    let dialog = page.getByRole('dialog', { name: '新增服务器资源' })
    const sectionTitles = await dialog.locator('.accounting-resource-form > section > header > strong').allTextContents()
    expect(sectionTitles).toEqual(['资源身份', '购买与到期', '服务器配置', '登录资料', '备注'])
    const serverSection = dialog.locator('.accounting-resource-form > section').filter({ hasText: '服务器配置' })
    await expect(serverSection.getByText('未记录的字段可以留空')).toBeVisible()
    await expect(serverSection.getByLabel('计算配置')).toBeVisible()
    await expect(serverSection.getByLabel('硬盘')).toBeVisible()
    await expect(serverSection.getByLabel('位置')).toBeVisible()
    await expect(serverSection.getByLabel('流量')).toBeVisible()
    await dialog.getByLabel('资源名称 *').fill(emptyName)
    await dialog.getByLabel('商家', { exact: true }).fill(merchantName)
    await dialog.locator('.merchant-create-option').click()
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog).toHaveCount(0)

    let record = page.locator('.accounting-resource-record').filter({ hasText: emptyName }).first()
    await record.locator('.accounting-resource-summary').click()
    await expect(record.locator('.resource-detail-grid dt').filter({ hasText: /^(计算配置|硬盘|位置|流量)$/ })).toHaveCount(0)

    await page.getByRole('button', { name: '新增资源' }).first().click()
    dialog = page.getByRole('dialog', { name: '新增服务器资源' })
    await dialog.getByLabel('资源名称 *').fill(filledName)
    await dialog.getByLabel('商家', { exact: true }).fill(merchantName)
    await dialog.getByLabel('计算配置').fill('1C1G')
    await dialog.getByLabel('硬盘').fill('50G NVMe')
    await dialog.getByLabel('位置').fill('Los Angeles')
    await dialog.getByLabel('流量').fill('100G/month')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog).toHaveCount(0)

    record = page.locator('.accounting-resource-record').filter({ hasText: filledName }).first()
    await record.locator('.accounting-resource-summary').click()
    await expect(record.locator('.resource-detail-grid')).toContainText('1C1G')
    await expect(record.locator('.resource-detail-grid')).toContainText('50G NVMe')
    await expect(record.locator('.resource-detail-grid')).toContainText('Los Angeles')
    await expect(record.locator('.resource-detail-grid')).toContainText('100G/month')
    await record.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: /编辑资源/ })
    await dialog.getByLabel('计算配置').fill('2C4G')
    await dialog.getByLabel('硬盘').fill('')
    await dialog.getByLabel('位置').fill('')
    await dialog.getByLabel('流量').fill('1TB')
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog).toHaveCount(0)

    record = page.locator('.accounting-resource-record').filter({ hasText: filledName }).first()
    if (!(await record.getAttribute('class'))?.includes('expanded')) {
      await record.locator('.accounting-resource-summary').click()
    }
    const details = record.locator('.resource-detail-grid')
    await expect(details).toContainText('2C4G')
    await expect(details).toContainText('1TB')
    await expect(details.getByText('硬盘', { exact: true })).toHaveCount(0)
    await expect(details.getByText('位置', { exact: true })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({
      path: `${evidenceDir}/${testInfo.project.name}-server-configuration.png`, fullPage: true,
    })
  })
})
