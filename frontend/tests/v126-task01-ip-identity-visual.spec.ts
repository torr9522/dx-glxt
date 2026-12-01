import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v126-task01'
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

async function createIdentity(page: Page, ipAddress: string, serverName: string) {
  await page.getByRole('button', { name: '新增IP 识别库' }).click()
  const modal = page.locator('.data-modal')
  await modal.getByLabel('IP 地址 *').fill(ipAddress)
  await modal.getByLabel('服务器名称 *').fill(serverName)
  await modal.getByRole('button', { name: '保存记录' }).click()
  await expect(modal).toHaveCount(0)
}

async function removeIdentity(page: Page, serverName: string, required = false) {
  const row = page.locator('.record-row').filter({ hasText: serverName })
  if (required) await expect(row).toHaveCount(1)
  else if (!await row.count()) return
  page.once('dialog', (dialog) => dialog.accept())
  await row.getByRole('button', { name: '删除' }).click()
  await expect(row).toHaveCount(0)
  await expect(page.locator('.loading-state')).toHaveCount(0)
}

test.describe('v1.2.6 task 01 IP identity readability', () => {
  let cleanupNames: string[] = []

  test.afterEach(async ({ page }) => {
    if (!cleanupNames.length) return
    await authenticate(page)
    await page.evaluate(async (names) => {
      const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
      const identities = await fetch('/api/ip-identities', { credentials: 'same-origin' }).then((response) => response.json())
      for (const identity of identities.filter((item: { server_name: string }) => names.includes(item.server_name))) {
        const response = await fetch(`/api/ip-identities/${identity.id}`, {
          method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': auth.csrf_token },
        })
        if (!response.ok && response.status !== 404) throw new Error(`identity cleanup failed: ${response.status}`)
      }
    }, cleanupNames)
    cleanupNames = []
  })

  test('keeps two isolated mappings readable while improving typography and touch targets', async ({ page }, testInfo) => {
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await authenticate(page)
    await page.goto('/manage?kind=ip-identities')
    await expect(page.getByRole('heading', { name: 'IP 识别库管理' })).toBeVisible()
    const suffix = `${testInfo.project.name}-${Date.now()}`
    const alphaName = `E2E_TEST identity alpha ${suffix}`
    const betaName = `E2E_TEST identity beta ${suffix}`
    cleanupNames = [alphaName, betaName]
    await removeIdentity(page, 'E2E_TEST example server alpha')
    await removeIdentity(page, 'E2E_TEST example server beta')
    const baselineCount = await page.evaluate(async () => {
      const response = await fetch('/api/ip-identities', { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`Failed to load identity baseline: ${response.status}`)
      return (await response.json()).length
    })
    await expect(page.locator('.record-row')).toHaveCount(baselineCount)
    await createIdentity(page, '192.0.2.121', alphaName)
    await createIdentity(page, '198.51.100.87', betaName)
    await expect(page.locator('.record-row')).toHaveCount(baselineCount + 2)
    const alphaRow = page.locator('.record-row').filter({ hasText: alphaName })
    const betaRow = page.locator('.record-row').filter({ hasText: betaName })
    await expect(alphaRow).toContainText('192.0.2.121')
    await expect(betaRow).toContainText('198.51.100.87')

    const metrics = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      return {
        pageTitle: style('.ip-identity-page .view-header h1').fontSize,
        managementTitle: style('.records-panel h2').fontSize,
        count: style('.records-panel header p').fontSize,
        ip: style('.record-main strong').fontSize,
        server: style('.record-main p').fontSize,
        rowHeight: rect('.record-row').height,
        editWidth: rect('.record-actions button').width,
        editHeight: rect('.record-actions button').height,
        addButton: style('.records-panel .icon-text-button').fontSize,
      }
    })
    expect(metrics).toEqual(expect.objectContaining({
      pageTitle: '24px', managementTitle: '16px', count: '13px', ip: '16px', server: '15px', addButton: '14px',
    }))
    expect(metrics.rowHeight).toBeGreaterThanOrEqual(74)
    expect(metrics.editWidth).toBeGreaterThanOrEqual(40)
    expect(metrics.editHeight).toBeGreaterThanOrEqual(40)

    await alphaRow.getByRole('button', { name: '编辑' }).click()
    const editModal = page.locator('.data-modal')
    await expect(editModal.getByLabel('IP 地址 *')).toHaveValue('192.0.2.121')
    await expect(editModal.getByLabel('服务器名称 *')).toHaveValue(alphaName)
    const formMetrics = await editModal.evaluate((element) => ({
      title: getComputedStyle(element.querySelector('h2')!).fontSize,
      label: getComputedStyle(element.querySelector('label > span')!).fontSize,
      input: getComputedStyle(element.querySelector('input')!).fontSize,
    }))
    expect(formMetrics).toEqual({ title: '20px', label: '13px', input: '15px' })
    await editModal.getByRole('button', { name: '关闭' }).click()

    await page.getByRole('button', { name: '新增IP 识别库' }).click()
    const createModal = page.locator('.data-modal')
    await expect(createModal.getByLabel('IP 地址 *')).toBeVisible()
    await expect(createModal.getByLabel('服务器名称 *')).toBeVisible()
    await createModal.getByRole('button', { name: '取消' }).click()
    await expect(page.locator('.record-row')).toHaveCount(baselineCount + 2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    expect(consoleErrors).toEqual([])
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-ip-identity-readability.png`, fullPage: true })
    await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n') || 'No console errors', contentType: 'text/plain' })
    await removeIdentity(page, alphaName, true)
    await removeIdentity(page, betaName, true)
    await expect(page.locator('.record-row')).toHaveCount(baselineCount)
  })
})
