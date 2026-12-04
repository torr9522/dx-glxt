import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/line-centric-v120'
const username = process.env.DX_GLXT_TEST_USERNAME || 'e2e_admin'
const password = process.env.DX_GLXT_TEST_PASSWORD_FILE
  ? readFileSync(process.env.DX_GLXT_TEST_PASSWORD_FILE, 'utf8').trim()
  : 'E2E-only-password-8472'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => document.body.innerText.includes('创建首位管理员') || document.body.innerText.includes('登录私人线路库') || document.body.innerText.includes('线路总览'))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByText('载入明确标记为 DEMO').click()
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function createRoute(page: Page, suffix: string, person: string, expiry: string) {
  await page.getByRole('button', { name: '新建线路' }).click()
  const chooser = page.getByRole('dialog', { name: '选择新建线路方式' })
  await expect(chooser).toBeVisible()
  await chooser.getByRole('button', { name: /表单创建/ }).click()
  const modal = page.locator('.route-editor-modal')
  await expect(modal).toBeVisible()
  await modal.getByLabel('线路名称 *').fill(`E2E_TEST ${suffix} 示例出口 A`)
  await modal.getByLabel('到期时间').fill(expiry)
  await modal.getByLabel('标签').fill('E2E_TEST, 家宽')
  await modal.getByLabel('来源面板 / 来源').fill('E2E_TEST 自有面板')
  await modal.getByLabel('分流模式').selectOption('ai')
  await modal.getByLabel('线路备注').fill(`${person} 独立业务备注`)
  await modal.getByLabel('快速新增使用者').fill(person)

  const first = modal.locator('.route-step-editor .step-editor-card').first()
  await first.getByLabel('名称 *').fill('示例入口')
  await first.getByLabel('IP / 地址').fill('192.0.2.10')
  await first.getByRole('spinbutton', { name: '端口' }).fill('18080')
  await first.getByLabel('协议 / 转发类型').fill('GOST 多端口')
  await first.getByLabel('传输方式').selectOption('TCP+UDP')

  for (const [role, name, address, port] of [
    ['ix', '示例交换点 B', 'qix.example.test', ''],
    ['landing', '示例落地 E', '198.51.100.20', '443'],
  ] as const) {
    await modal.locator('.add-step-control select').selectOption(role)
    await modal.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const step = modal.locator('.route-step-editor .step-editor-card').last()
    await step.getByLabel('名称 *').fill(name)
    if (role === 'ix') await step.getByLabel('域名').fill(address)
    else await step.getByLabel('IP / 地址').fill(address)
    if (port) await step.getByRole('spinbutton', { name: '端口' }).fill(port)
    await step.getByLabel('别名').fill(role === 'ix' ? '前海中转' : `${name}别名`)
  }
  const split = modal.locator('.split-config-editor')
  const output = split.locator('.split-output-card').last()
  await output.getByLabel('出口名称 *').fill('示例出口 A')
  await output.getByLabel('IP / 地址').fill('203.0.113.30')
  await output.getByRole('spinbutton', { name: '端口' }).fill('8443')
  await output.getByLabel('别名').fill('示例出口 A别名')
  await modal.getByRole('button', { name: '添加字段' }).click()
  await modal.locator('.extra-editor input').nth(0).fill('商家名称')
  await modal.locator('.extra-editor input').nth(1).fill('E2E_TEST_VENDOR')
  await modal.getByRole('button', { name: '预览线路' }).click()
  await expect(modal.getByLabel('线路创建预览')).toBeVisible()
  await modal.getByRole('button', { name: '确认创建线路' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: `E2E_TEST ${suffix} 示例出口 A` })).toBeVisible()
}

test.describe('DX-GLXT v1.2 line-centric real UI', () => {
  test.setTimeout(90_000)
  let cleanupPrefix: string | null = null

  test.afterEach(async ({ page }) => {
    if (!cleanupPrefix) return
    await authenticate(page)
    await page.evaluate(async (prefix) => {
      const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
      const headers = { 'X-CSRF-Token': auth.csrf_token }
      const routes = await fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json())
      for (const route of routes.filter((item: { name: string }) => item.name.startsWith(`E2E_TEST ${prefix}`))) {
        const response = await fetch(`/api/business-routes/${route.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
        if (!response.ok && response.status !== 404) throw new Error(`v120 route cleanup failed: ${response.status}`)
      }
      const people = await fetch('/api/persons', { credentials: 'same-origin' }).then((response) => response.json())
      for (const person of people.filter((item: { name: string }) => item.name.startsWith(`E2E_TEST ${prefix}`))) {
        const response = await fetch(`/api/persons/${person.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
        if (!response.ok && response.status !== 404) throw new Error(`v120 person cleanup failed: ${response.status}`)
      }
    }, cleanupPrefix)
    cleanupPrefix = null
  })

  test('desktop route overview, independent records, person view, search, edit and graph', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)
    const prefix = `V120_${testInfo.workerIndex}_${Date.now()}`
    cleanupPrefix = prefix
    const personA = `E2E_TEST ${prefix} 示例用户甲`
    const personB = `E2E_TEST ${prefix} 示例用户乙`
    const routeA = `${personA} 示例出口 A`
    const routeB = `${personB} 示例出口 A`
    await expect(page.locator('.business-route-record')).toHaveCount(6)
    await page.screenshot({ path: `${evidenceDir}/desktop-route-overview.png`, fullPage: true })

    await createRoute(page, `${prefix} 示例用户甲`, personA, '2026-12-30')
    await createRoute(page, `${prefix} 示例用户乙`, personB, '2027-01-15')
    await expect(page.locator('.business-route-record')).toHaveCount(8)

    await page.getByRole('button', { name: '按使用者' }).click()
    await expect(page.locator('.person-route-group').filter({ hasText: personA })).toContainText(routeA)
    await expect(page.locator('.person-route-group').filter({ hasText: personB })).toContainText(routeB)
    await page.getByRole('button', { name: '按线路' }).click()

    const searchbox = page.getByRole('searchbox', { name: '搜索业务线路' })
    for (const query of [personA, '18080', '180', '示例交换点 B', '示例出口 A', '203.0.113.30', 'E2E_TEST_VENDOR', '不存在的关键词']) {
      await searchbox.fill(query)
      await page.getByRole('button', { name: '搜索', exact: true }).click()
      await expect(page.locator('.active-query')).toContainText(query)
      if (query === '不存在的关键词') await expect(page.getByText('没有找到匹配线路')).toBeVisible()
      else await expect(page.locator('.business-route-record').first()).toBeVisible()
    }
    await page.getByRole('button', { name: '返回全部线路' }).click()

    const zhang = page.locator('.business-route-record').filter({ hasText: routeA }).first()
    if (!(await zhang.getAttribute('class'))?.includes('expanded')) await zhang.locator('.route-summary-row').click()
    await expect(zhang.locator('.ordered-route-path')).toContainText('示例入口')
    await expect(zhang.locator('.ordered-route-path')).toContainText('示例出口 A')
    await expect(zhang.locator('.route-split-summary')).toContainText('示例出口 A')
    await zhang.getByRole('button', { name: '编辑', exact: true }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await editor.getByLabel('到期时间').fill('2028-05-06')
    await editor.getByLabel('线路备注').fill('E2E_TEST 示例用户甲已修改，不影响示例用户乙')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(editor).toBeHidden()
    await expect(zhang).toContainText('2028-05-06')
    const li = page.locator('.business-route-record').filter({ hasText: routeB }).first()
    await li.locator('.route-summary-row').click()
    await expect(li).toContainText('2027-01-15')
    await expect(li).not.toContainText('示例用户甲已修改')

    await li.getByRole('button', { name: '关系图' }).click()
    await expect(page.getByRole('dialog', { name: /关系图/ })).toBeVisible()
    for (const name of ['适配全部节点', '回到当前焦点', '放大', '缩小', '重置视图']) await page.getByRole('button', { name }).click()
    const canvas = page.getByRole('img', { name: '端口关系图' })
    const box = await canvas.boundingBox()
    if (box) await page.mouse.click(box.x + box.width * .75, box.y + box.height / 2)
    await page.screenshot({ path: `${evidenceDir}/desktop-route-graph.png`, fullPage: false })
    await page.getByRole('button', { name: '关闭关系图' }).click()
    await page.screenshot({ path: `${evidenceDir}/desktop-route-expanded.png`, fullPage: true })

    await searchbox.fill('示例交换点 B')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('示例交换点 B')
    await page.getByRole('button', { name: '按使用者' }).click()
    await page.reload()
    await expect(page.locator('.active-query')).toContainText('示例交换点 B')
    await expect(page.getByRole('button', { name: '按使用者' })).toHaveClass(/active/)
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)
    await page.locator('.route-filter-controls select').selectOption('active')
    const historyRoute = page.locator('.business-route-record').first()
    await historyRoute.locator('.route-summary-row').click()
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(1)
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(100)
    const beforeBackBox = await historyRoute.boundingBox()
    expect(beforeBackBox).not.toBeNull()
    const beforeBackScroll = await page.evaluate(() => window.scrollY)
    await page.getByRole('link', { name: '数据管理' }).click()
    await expect(page).toHaveURL(/\/manage$/)
    await page.goBack()
    await expect(page.locator('.active-query')).toContainText('示例交换点 B')
    await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue('示例交换点 B')
    await expect(page.getByRole('button', { name: '按使用者' })).toHaveClass(/active/)
    await expect(page.locator('.route-filter-controls select')).toHaveValue('active')
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)
    await expect.poll(async () => page.evaluate((previousScroll) => {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      return Math.abs(window.scrollY - Math.min(previousScroll, maxScroll))
    }, beforeBackScroll)).toBeLessThanOrEqual(2)
    const afterBackBox = await page.locator('.business-route-record').first().boundingBox()
    expect(afterBackBox).not.toBeNull()
    const afterBackScroll = await page.evaluate(() => window.scrollY)
    expect(Math.abs((afterBackBox!.y - beforeBackBox!.y) - (beforeBackScroll - afterBackScroll))).toBeLessThanOrEqual(2)
    await page.goForward()
    await expect(page).toHaveURL(/\/manage/)
    await page.getByRole('link', { name: '线路总览' }).click()
    await expect(page).toHaveURL(/\/routes$/)
    await expect(page.locator('.active-query')).toHaveCount(0)

    const protectedDemo = page.locator('.business-route-record').filter({ hasText: '[DEMO] 示例交换点 A → 示例出口 A' }).first()
    await protectedDemo.locator('.route-summary-row').click()
    page.once('dialog', (dialog) => dialog.accept())
    await protectedDemo.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.route-page-error')).toContainText('旧版使用者分配引用')
    await expect(protectedDemo).toBeVisible()

    for (const name of [routeA, routeB]) {
      const record = page.locator('.business-route-record').filter({ hasText: name }).first()
      if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await record.getByRole('button', { name: '删除' }).click()
      await expect(page.locator('.business-route-record').filter({ hasText: name })).toHaveCount(0)
    }
    await page.getByRole('link', { name: '数据管理' }).click()
    await page.getByRole('button', { name: /^使用者\s*\d+$/ }).click()
    for (const person of [personA, personB]) {
      const row = page.locator('.record-row').filter({ hasText: person })
      page.once('dialog', (dialog) => dialog.accept())
      await row.getByRole('button', { name: '删除' }).click()
      await expect(row).toHaveCount(0)
    }
  })

  test('mobile route list, person projection, expansion and touch graph', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only')
    await authenticate(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    await page.getByRole('button', { name: '按使用者' }).tap()
    await expect(page.getByRole('heading', { name: '[DEMO] 示例用户甲', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '按线路' }).tap()
    const route = page.locator('.business-route-record').filter({ hasText: '[DEMO] 示例交换点 A → 示例出口 A' }).first()
    await route.locator('.route-summary-row').tap()
    await expect(route.locator('.ordered-route-path')).toBeVisible()
    await route.getByRole('button', { name: '关系图' }).tap()
    await expect(page.getByRole('dialog', { name: /关系图/ })).toBeVisible()
    await page.getByRole('button', { name: '放大' }).tap()
    await page.getByRole('button', { name: '回到当前焦点' }).tap()
    await page.getByRole('button', { name: '适配全部节点' }).tap()
    await page.screenshot({ path: `${evidenceDir}/mobile-route-graph.png`, fullPage: false })
    await page.getByRole('button', { name: '关闭关系图' }).tap()
    await page.screenshot({ path: `${evidenceDir}/mobile-route-overview.png`, fullPage: true })
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(mobileOverflow).toBeLessThanOrEqual(1)
  })
})
