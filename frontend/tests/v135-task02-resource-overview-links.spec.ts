import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v135-task02-resource-overview-links'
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

async function createResource(page: Page, values: {
  name: string
  merchant: string
  account?: string
  renewalUrl?: string
  password?: string
}) {
  await page.getByRole('button', { name: '新增资源' }).first().click()
  const dialog = page.getByRole('dialog', { name: '新增服务器资源' })
  await dialog.getByLabel('资源名称 *').fill(values.name)
  await dialog.getByLabel('商家', { exact: true }).fill(values.merchant)
  const createMerchant = dialog.locator('.merchant-create-option')
  if (await createMerchant.isVisible()) await createMerchant.click()
  if (values.account) await dialog.getByLabel('账号').fill(values.account)
  if (values.renewalUrl) await dialog.getByLabel('续费网站').fill(values.renewalUrl)
  if (values.password) await dialog.getByLabel('密码', { exact: true }).fill(values.password)
  await dialog.getByRole('button', { name: '新增资源' }).click()
  await expect(dialog).toHaveCount(0)
}

test.describe('v1.3.5 task 02 account and renewal URL overview', () => {
  let cleanupPrefix = ''

  test.afterEach(async ({ page }) => {
    if (!cleanupPrefix) return
    await cleanupFixtures(page, cleanupPrefix)
    cleanupPrefix = ''
  })

  test('shows authenticated account and safe renewal links without exposing passwords', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    cleanupPrefix = `E2E_TEST_TASK02_${testInfo.project.name}_${Date.now()}`
    const merchant = `${cleanupPrefix}_MERCHANT`
    const linkedName = `${cleanupPrefix}_LINKED`
    const emptyName = `${cleanupPrefix}_EMPTY`
    const unsafeName = `${cleanupPrefix}_UNSAFE`
    const account = `long-account-${'x'.repeat(48)}@example.test`
    const secret = 'E2E-task02-secret-8472'

    await page.context().route('https://dmit.io/**', (route) => route.fulfill({
      status: 200, contentType: 'text/html', body: '<title>renewal target</title>',
    }))
    await authenticate(page)
    await openAccounting(page, mobile)
    await createResource(page, {
      name: linkedName, merchant, account, renewalUrl: 'dmit.io', password: secret,
    })
    await createResource(page, { name: emptyName, merchant })
    await createResource(page, { name: unsafeName, merchant, renewalUrl: 'javascript:alert(1)' })

    const linked = page.locator('.accounting-resource-record').filter({ hasText: linkedName }).first()
    const linkedSummary = linked.locator('.accounting-resource-summary')
    await expect(linkedSummary).toContainText(account)
    await expect(linkedSummary).not.toContainText(secret)
    const renewalLink = linkedSummary.getByRole('link', { name: 'dmit.io' })
    await expect(renewalLink).toHaveAttribute('href', 'https://dmit.io/')
    await expect(renewalLink).toHaveAttribute('target', '_blank')
    await expect(renewalLink).toHaveAttribute('rel', 'noopener noreferrer')
    const popupPromise = page.waitForEvent('popup')
    await renewalLink.click()
    const popup = await popupPromise
    await popup.waitForLoadState('domcontentloaded')
    expect(popup.url()).toBe('https://dmit.io/')
    await popup.close()
    await expect(linked).not.toHaveClass(/expanded/)

    const empty = page.locator('.accounting-resource-record').filter({ hasText: emptyName }).first()
    await expect(empty.locator('.accounting-resource-summary small')).toHaveText(['未记录', '未记录', '未记录', '未记录日期'])
    const unsafe = page.locator('.accounting-resource-record').filter({ hasText: unsafeName }).first()
    await expect(unsafe.locator('.accounting-resource-summary').getByRole('link')).toHaveCount(0)
    await expect(unsafe.locator('.accounting-resource-summary')).toContainText('未记录')

    const listed = await page.evaluate(async (targetName) => {
      const response = await fetch('/api/accounting/resources', { credentials: 'same-origin' })
      return (await response.json()).find((item: { name: string }) => item.name === targetName)
    }, linkedName)
    expect(listed.account).toBe(account)
    expect(listed.renewal_url).toBe('https://dmit.io')
    expect(listed.password).toBeUndefined()
    expect(listed.password_ciphertext).toBeUndefined()
    expect(JSON.stringify(listed)).not.toContain(secret)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({
      path: `${evidenceDir}/${testInfo.project.name}-account-renewal-overview.png`, fullPage: true,
    })
  })
})
