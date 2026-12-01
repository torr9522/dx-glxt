import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task04'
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

async function expectRenderedIcons(page: Page, minimum: number) {
  await expect.poll(() => page.locator('svg.lucide:visible').count()).toBeGreaterThanOrEqual(minimum)
  const invalid = await page.locator('svg.lucide:visible').evaluateAll((icons) => icons.flatMap((icon) => {
    const box = icon.getBoundingClientRect()
    const viewBox = icon.getAttribute('viewBox')
    const graphics = icon.querySelectorAll('path, circle, line, polyline, polygon, rect').length
    return box.width > 0 && box.height > 0 && viewBox === '0 0 24 24' && graphics > 0
      ? []
      : [{ className: icon.getAttribute('class'), width: box.width, height: box.height, viewBox, graphics }]
  }))
  expect(invalid).toEqual([])
}

test.describe('v1.3.0 task 04 official Lucide Vue package', () => {
  test('renders navigation, route, graph, accounting and backup icons', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const consoleErrors: string[] = []
    const vueWarnings: string[] = []
    const pageErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
      if (message.type() === 'warning' && message.text().includes('[Vue warn]')) vueWarnings.push(message.text())
    })
    page.on('pageerror', (error) => pageErrors.push(error.message))

    await authenticate(page)
    await expectRenderedIcons(page, 8)
    await expect(page.locator('svg.lucide-search:visible').first()).toBeVisible()

    const firstRoute = page.locator('.business-route-record').first()
    await firstRoute.locator('.route-summary-row').click()
    await expect(firstRoute.locator('svg.lucide-network').first()).toBeVisible()
    await firstRoute.getByRole('button', { name: '关系图' }).click()
    await expect(page.locator('.route-graph-modal')).toBeVisible()
    await expectRenderedIcons(page, 10)
    await expect(page.locator('.graph-toolbar svg.lucide').first()).toBeVisible()
    await page.getByRole('button', { name: '关闭关系图' }).click()

    if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
    else {
      const link = page.locator('.sidebar').getByRole('link', { name: '资源总览' })
      if (!await link.isVisible()) await page.locator('.sidebar').getByRole('button', { name: '记账系统' }).click()
      await link.click()
    }
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    await expectRenderedIcons(page, 8)
    await page.getByRole('button', { name: '新增资源' }).first().click()
    const editor = page.getByRole('dialog', { name: '新增服务器资源' })
    await expect(editor.locator('svg.lucide-calendar-days')).toHaveCount(2)
    await editor.getByRole('button', { name: '取消' }).click()

    if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '备份' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '备份恢复' }).click()
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    await expectRenderedIcons(page, 8)
    await expect(page.locator('svg.lucide-archive:visible').first()).toBeVisible()
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-lucide-pages.png`, fullPage: true })

    expect(consoleErrors).toEqual([])
    expect(vueWarnings).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
