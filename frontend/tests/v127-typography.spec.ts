import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const phase = process.env.DX_GLXT_TYPOGRAPHY_PHASE || 'after'
const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v127-typography'
mkdirSync(evidenceDir, { recursive: true })

async function screenshot(page: Page, project: string, name: string, target?: Locator) {
  const path = `${evidenceDir}/${phase}-${project}-${name}.png`
  if (target) await target.screenshot({ path })
  else await page.screenshot({ path, fullPage: true })
}

async function visibleSmallText(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].flatMap((element) => {
    const directText = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() || '')
      .join(' ')
      .trim()
    if (!directText || !element.offsetParent) return []
    const size = Number.parseFloat(getComputedStyle(element).fontSize)
    if (size === 0 || size >= 12 || element.closest('svg')) return []
    return [{ tag: element.tagName, className: element.className, text: directText.slice(0, 80), size }]
  }))
}

async function authenticate(page: Page, project: string) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await screenshot(page, project, 'login')
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByText('载入明确标记为 DEMO 的验收数据').click()
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await screenshot(page, project, 'login')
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

async function navigate(page: Page, mobile: boolean, destination: 'routes' | 'manage' | 'accounting' | 'backup') {
  if (mobile) {
    const labels = { routes: '线路', manage: '数据', accounting: '记账', backup: '备份' }
    await page.locator('.mobile-nav').getByRole('link', { name: labels[destination] }).tap()
    return
  }
  if (destination === 'routes' || destination === 'manage') {
    const group = page.locator('.sidebar').getByRole('button', { name: '线路系统' })
    if (await group.getAttribute('aria-expanded') === 'false') await group.click()
  }
  if (destination === 'accounting') {
    const group = page.locator('.sidebar').getByRole('button', { name: '记账系统' })
    if (await group.getAttribute('aria-expanded') === 'false') await group.click()
  }
  const labels = { routes: '线路总览', manage: '数据管理', accounting: '资源总览', backup: '备份恢复' }
  await page.locator('.sidebar').getByRole('link', { name: labels[destination] }).click()
}

test.describe('global typography system', () => {
  test('audits every primary page, modal and responsive layout', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const project = testInfo.project.name
    const findings: Record<string, Awaited<ReturnType<typeof visibleSmallText>>> = {}
    const audit = async (name: string) => { findings[name] = await visibleSmallText(page) }

    await authenticate(page, project)
    await screenshot(page, project, 'routes-overview')
    await audit('routes-overview')

    const firstRoute = page.locator('.business-route-record').first()
    await firstRoute.locator('.route-summary-row').click()
    await expect(firstRoute.getByText('完整线路')).toBeVisible()
    await screenshot(page, project, 'route-detail')
    await audit('route-detail')

    await firstRoute.getByRole('button', { name: '关系图' }).click()
    await expect(page.locator('.route-graph-modal')).toBeVisible()
    await screenshot(page, project, 'route-graph', page.locator('.route-graph-modal'))
    await audit('route-graph')
    await page.getByRole('button', { name: '关闭关系图' }).click()

    await firstRoute.getByRole('button', { name: '编辑' }).click()
    const routeEditor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(routeEditor).toBeVisible()
    await screenshot(page, project, 'route-editor', routeEditor)
    await audit('route-editor')
    await routeEditor.getByRole('button', { name: '取消' }).click()

    await navigate(page, mobile, 'manage')
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    for (const tab of await page.locator('.manager-tabs button').all()) await tab.click()
    await page.locator('.manager-tabs button').filter({ hasText: 'IP 识别库' }).click()
    await screenshot(page, project, 'data-management')
    await audit('data-management')
    await page.getByRole('button', { name: '新增IP 识别库' }).click()
    const dataModal = page.locator('.data-modal')
    await screenshot(page, project, 'data-modal', dataModal)
    await audit('data-modal')
    await dataModal.getByRole('button', { name: '取消' }).click()

    await navigate(page, mobile, 'accounting')
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    await screenshot(page, project, 'accounting-overview')
    await audit('accounting-overview')
    await page.getByRole('button', { name: '新增资源' }).first().click()
    let resourceDialog = page.getByRole('dialog', { name: '新增服务器资源' })
    await resourceDialog.getByRole('button', { name: '新增资源' }).click()
    await expect(resourceDialog.getByText('请填写资源名称')).toBeVisible()
    await resourceDialog.getByLabel('资源名称 *').fill(`E2E_TEST 字体 ${project}`)
    await resourceDialog.getByLabel('货币').selectOption('USD')
    await resourceDialog.getByLabel('购买金额').fill('36.90')
    await expect(resourceDialog.getByLabel('预估 CNY')).toHaveValue('245.86')
    await resourceDialog.getByLabel('购买日期', { exact: true }).fill('2026-11-30')
    await resourceDialog.getByLabel('到期日期', { exact: true }).fill('2027-11-30')
    await screenshot(page, project, 'accounting-resource-form', resourceDialog)
    await audit('accounting-resource-form')
    await resourceDialog.getByRole('button', { name: '新增资源' }).click()
    await expect(resourceDialog).toHaveCount(0)

    const resource = page.locator('.accounting-resource-record').filter({ hasText: `E2E_TEST 字体 ${project}` }).first()
    await resource.locator('.accounting-resource-summary').click()
    await expect(resource.getByText('245.86 CNY')).toBeVisible()
    await screenshot(page, project, 'accounting-resource-detail')
    await audit('accounting-resource-detail')
    await resource.locator('[data-resource-edit="detail"]').click()
    resourceDialog = page.getByRole('dialog', { name: /编辑资源/ })
    await screenshot(page, project, 'accounting-resource-edit', resourceDialog)
    await resourceDialog.getByRole('button', { name: '取消' }).click()

    await page.getByRole('button', { name: '按商家' }).click()
    await screenshot(page, project, 'accounting-by-merchant')
    await audit('accounting-by-merchant')
    await page.getByRole('button', { name: '商家管理' }).click()
    const merchantDialog = page.getByRole('dialog', { name: '商家管理' })
    await screenshot(page, project, 'merchant-manager', merchantDialog)
    await audit('merchant-manager')
    await merchantDialog.getByRole('button', { name: '关闭商家管理' }).click()

    await page.getByRole('button', { name: '按服务器' }).click()
    const cleanup = page.locator('.accounting-resource-record').filter({ hasText: `E2E_TEST 字体 ${project}` }).first()
    if (!(await cleanup.getAttribute('class'))?.includes('expanded')) await cleanup.locator('.accounting-resource-summary').click()
    page.once('dialog', (dialog) => dialog.accept())
    await cleanup.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.accounting-resource-record').filter({ hasText: `E2E_TEST 字体 ${project}` })).toHaveCount(0)

    await navigate(page, mobile, 'backup')
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    await screenshot(page, project, 'backup')
    await audit('backup')

    const metrics = await page.evaluate((isMobile) => ({
      pageTitle: getComputedStyle(document.querySelector('.view-header h1')!).fontSize,
      nav: getComputedStyle(document.querySelector(isMobile ? '.mobile-nav a' : '.nav-system-heading')!).fontSize,
      button: getComputedStyle((document.querySelector('.button') || document.querySelector('.action-tile'))!).fontSize,
    }), mobile)
    writeFileSync(`${evidenceDir}/${phase}-${project}-font-audit.json`, JSON.stringify({ metrics, findings }, null, 2))

    if (phase === 'after') {
      expect(Object.values(findings).flat()).toEqual([])
      expect(Number.parseFloat(metrics.pageTitle)).toBeGreaterThanOrEqual(24)
      expect(Number.parseFloat(metrics.nav)).toBeGreaterThanOrEqual(14)
      expect(Number.parseFloat(metrics.button)).toBeGreaterThanOrEqual(14)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    }
  })
})
