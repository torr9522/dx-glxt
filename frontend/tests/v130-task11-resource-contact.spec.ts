import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task11'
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

async function clearSearch(page: Page) {
  const search = page.getByRole('searchbox', { name: '搜索服务器资源' })
  await search.fill('')
  await search.press('Enter')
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
      if (!response.ok) throw new Error(`cleanup failed: ${response.status}`)
    }
  }, name)
  await page.reload()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
  await expect(page.locator('.accounting-resource-record').filter({ hasText: name })).toHaveCount(0)
}

test.describe('v1.3.0 task 11 accounting resource contact', () => {
  test('creates, lays out, edits, searches, renews and clears contact', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    const suffix = mobile ? 'mobile' : 'desktop'
    const name = `E2E_TEST 联系方式 ${suffix}`
    const originalContact = `NS 用户名 contact-${suffix}-abc123`
    const updatedContact = `Telegram @contact-${suffix}-updated`
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)
    await openAccounting(page, mobile)
    await deleteResource(page, name)

    await page.getByRole('button', { name: '新增资源' }).first().click()
    let modal = page.getByRole('dialog', { name: '新增服务器资源' })
    await modal.getByLabel('资源名称 *').fill(name)
    await modal.getByLabel('联系方式').fill(originalContact)
    await modal.getByLabel('域名').fill('contact-layout.example.test')
    const contactBox = await modal.getByLabel('联系方式').boundingBox()
    const domainBox = await modal.getByLabel('域名').boundingBox()
    expect(contactBox).not.toBeNull()
    expect(domainBox).not.toBeNull()
    if (mobile) expect(contactBox!.y).toBeLessThan(domainBox!.y)
    else {
      expect(Math.abs(contactBox!.y - domainBox!.y)).toBeLessThan(3)
      expect(contactBox!.x).toBeLessThan(domainBox!.x)
    }
    await modal.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-contact-domain-layout.png` })
    await modal.getByRole('button', { name: '新增资源' }).click()

    let row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await row.locator('.accounting-resource-summary').click()
    await expect(row.locator('.resource-detail-grid')).toContainText(originalContact)
    await row.locator('[data-resource-edit="detail"]').click()
    modal = page.getByRole('dialog', { name: /编辑资源/ })
    await expect(modal.getByLabel('联系方式')).toHaveValue(originalContact)
    await modal.getByLabel('联系方式').fill(updatedContact)
    await modal.getByRole('button', { name: '保存修改' }).click()

    const search = page.getByRole('searchbox', { name: '搜索服务器资源' })
    await search.fill(`contact-${suffix}-updated`)
    await search.press('Enter')
    row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await expect(row).toBeVisible()
    await expect(page.locator('.accounting-resource-record')).toHaveCount(1)

    await row.getByRole('button', { name: `续期 ${name}` }).click()
    modal = page.getByRole('dialog', { name: `续期资源：${name}` })
    await modal.getByLabel('本次续期周期').selectOption('月付')
    await expect(modal.locator('.renewal-preview dd')).toHaveCount(3)
    await modal.getByRole('button', { name: '确认续期' }).click()

    await clearSearch(page)
    row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    await row.locator('.accounting-resource-summary').click()
    await expect(row.locator('.resource-detail-grid')).toContainText(updatedContact)
    await row.locator('[data-resource-edit="detail"]').click()
    modal = page.getByRole('dialog', { name: /编辑资源/ })
    await modal.getByLabel('联系方式').fill('')
    await modal.getByRole('button', { name: '保存修改' }).click()

    row = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
    if (!(await row.getAttribute('class'))?.includes('expanded')) {
      await row.locator('.accounting-resource-summary').click()
    }
    const contactDetail = row.locator('.resource-detail-grid dt', { hasText: /^联系方式$/ }).locator('..')
    await expect(contactDetail).toContainText('未记录')
    await search.fill(`contact-${suffix}-updated`)
    await search.press('Enter')
    await expect(page.locator('.accounting-resource-record')).toHaveCount(0)
    await expect(page.getByText('没有找到匹配资源')).toBeVisible()

    await deleteResource(page, name)
    expect(consoleErrors).toEqual([])
  })
})
