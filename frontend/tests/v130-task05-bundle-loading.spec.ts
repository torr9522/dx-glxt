import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task05'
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

async function navigate(page: Page, mobile: boolean, destination: 'routes' | 'manage' | 'accounting' | 'backup') {
  if (mobile) {
    const labels = { routes: '线路', manage: '数据', accounting: '记账', backup: '备份' }
    await page.locator('.mobile-nav').getByRole('link', { name: labels[destination] }).tap()
    return
  }
  const labels = { routes: '线路总览', manage: '数据管理', accounting: '资源总览', backup: '备份恢复' }
  const link = page.locator('.sidebar').getByRole('link', { name: labels[destination] })
  if (!await link.isVisible()) {
    const group = destination === 'accounting' ? '记账系统' : '线路系统'
    await page.locator('.sidebar').getByRole('button', { name: group }).click()
  }
  await link.click()
}

test.describe('v1.3.0 task 05 route and graph lazy loading', () => {
  test('loads route modules on demand and keeps graph engine out of first view', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const scripts = new Set<string>()
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname.split('/').pop() || ''
      if (path.endsWith('.js')) scripts.add(path)
    })
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('pageerror', (error) => pageErrors.push(error.message))

    await authenticate(page)
    const initialScripts = [...scripts].sort()
    expect(initialScripts.some((name) => name.startsWith('RouteOverview-'))).toBe(true)
    expect(initialScripts.some((name) => name.startsWith('AccountingOverview-'))).toBe(false)
    expect(initialScripts.some((name) => name.startsWith('DataManager-'))).toBe(false)
    expect(initialScripts.some((name) => name.startsWith('BackupView-'))).toBe(false)
    expect(initialScripts.some((name) => name.startsWith('GraphView.'))).toBe(false)
    expect(initialScripts.some((name) => name.startsWith('graph-engine-'))).toBe(false)
    expect(initialScripts.some((name) => name.startsWith('graph-layout-'))).toBe(false)

    const firstRoute = page.locator('.business-route-record').first()
    await firstRoute.locator('.route-summary-row').click()
    const graphStart = Date.now()
    await firstRoute.getByRole('button', { name: '关系图' }).click()
    await expect(page.locator('.route-graph-modal')).toBeVisible()
    await expect(page.locator('.graph-canvas')).toBeVisible()
    const graphOpenMs = Date.now() - graphStart
    expect([...scripts].some((name) => name.startsWith('GraphView.'))).toBe(true)
    expect([...scripts].some((name) => name.startsWith('graph-engine-'))).toBe(true)
    expect([...scripts].some((name) => name.startsWith('graph-layout-'))).toBe(true)
    await page.locator('.route-graph-modal').screenshot({ path: `${evidenceDir}/${testInfo.project.name}-lazy-loaded-graph.png` })
    await page.getByRole('button', { name: '关闭关系图' }).click()

    const accountingStart = Date.now()
    await navigate(page, mobile, 'accounting')
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    const accountingOpenMs = Date.now() - accountingStart
    expect([...scripts].some((name) => name.startsWith('AccountingOverview-'))).toBe(true)

    await navigate(page, mobile, 'manage')
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    expect([...scripts].some((name) => name.startsWith('DataManager-'))).toBe(true)

    await navigate(page, mobile, 'backup')
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    expect([...scripts].some((name) => name.startsWith('BackupView-'))).toBe(true)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-lazy-loaded-backup.png`, fullPage: true })

    const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => {
      const timing = entry as PerformanceResourceTiming
      return { name: timing.name.split('/').pop(), duration: timing.duration, transferSize: timing.transferSize, decodedBodySize: timing.decodedBodySize }
    }).filter((entry) => entry.name?.endsWith('.js')))
    writeFileSync(`${evidenceDir}/${testInfo.project.name}-network.json`, JSON.stringify({ initialScripts, allScripts: [...scripts].sort(), graphOpenMs, accountingOpenMs, resources }, null, 2))

    expect(graphOpenMs).toBeLessThan(8_000)
    expect(accountingOpenMs).toBeLessThan(8_000)
    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
