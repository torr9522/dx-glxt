import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v123-task04'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

function fieldRow(inspector: Locator, label: string) {
  return inspector.locator('dt', { hasText: label }).locator('..')
}

async function searchFor(page: Page, query: string, routeName: string) {
  await page.getByRole('search').getByLabel('搜索业务线路').fill(query)
  await page.getByRole('search').getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toBeVisible()
  await page.getByRole('button', { name: '清空搜索' }).click()
}

test.describe('v1.2.3 task 04 free route fields', () => {
  let cleanupRouteName: string | null = null

  test.afterEach(async ({ page }) => {
    if (!cleanupRouteName) return
    await authenticate(page)
    await page.evaluate(async (routeName) => {
      const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
      const routes = await fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json())
      for (const route of routes.filter((item: { name: string }) => item.name === routeName)) {
        const response = await fetch(`/api/business-routes/${route.id}`, {
          method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': auth.csrf_token },
        })
        if (!response.ok && response.status !== 404) throw new Error(`route cleanup failed: ${response.status}`)
      }
    }, cleanupRouteName)
    cleanupRouteName = null
  })

  test('stores, searches, and directly edits protocol, transport, panel, and user-only notes', async ({ page }, testInfo) => {
    test.setTimeout(90_000)
    await authenticate(page)
    const routeName = `E2E_TEST TASK04 ${testInfo.project.name}-${Date.now()}`
    cleanupRouteName = routeName
    const existing = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (await existing.isVisible().catch(() => false)) {
      if (!(await existing.getAttribute('class'))?.includes('expanded')) await existing.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await existing.getByRole('button', { name: '删除' }).click()
      await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
    }

    await page.getByRole('button', { name: '新建线路' }).first().click()
    await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
    const editor = page.getByRole('dialog', { name: '表单创建线路' })
    await editor.getByLabel('线路名称 *').fill(routeName)

    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST 自由字段入口')
    await entry.getByLabel('IP / 地址').fill('192.0.2.41')
    await entry.getByLabel('协议 / 转发类型').fill('Shadowsocks')
    await entry.getByLabel('传输方式').selectOption('TCP')
    await entry.getByLabel('来源面板').fill('E2E_TEST 自定义面板甲')
    await entry.getByLabel('节点备注').fill('E2E_TEST 用户备注甲')

    await editor.locator('.add-step-control select').selectOption('ix')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const ix = editor.locator('.route-step-editor .step-editor-card').nth(1)
    await ix.getByLabel('名称 *').fill('E2E_TEST 自由字段 IX')
    await ix.getByLabel('协议 / 转发类型').fill('Shadowsocks')
    await ix.getByLabel('传输方式').selectOption('TCP+UDP')
    await ix.getByLabel('来源面板').fill('E2E_TEST 自定义面板乙')

    await editor.locator('.add-step-control select').selectOption('landing')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const landing = editor.locator('.route-step-editor .step-editor-card').nth(2)
    await landing.getByLabel('名称 *').fill('E2E_TEST 自由字段落地')
    await landing.getByLabel('IP / 地址').fill('198.51.100.41')
    await landing.getByLabel('协议 / 转发类型').fill('GOST 多端口')
    await landing.getByLabel('传输方式').selectOption('TCP')

    const split = editor.locator('.split-config-editor')
    await split.getByLabel('分流模式').selectOption('ai')
    const output = split.locator('.split-output-card')
    await output.getByLabel('出口名称 *').fill('E2E_TEST 自由字段出口')
    await output.getByLabel('协议 / 转发类型').fill('GOST 多端口')
    await output.getByLabel('传输方式').selectOption('TCP+UDP')
    await output.getByLabel('来源面板').fill('E2E_TEST 出口自定义面板')
    await output.getByLabel('出口备注').fill('E2E_TEST 用户备注出口')

    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()
    let record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record).toContainText('Shadowsocks')
    await expect(record).toContainText('GOST 多端口')
    await expect(record).toContainText('TCP+UDP')
    await expect(record).toContainText('E2E_TEST 自定义面板甲')
    await expect(record).toContainText('E2E_TEST 用户备注甲')
    await expect(record).not.toContainText('协议：Shadowsocks')

    await searchFor(page, 'E2E_TEST 自定义面板甲', routeName)
    await searchFor(page, 'Shadowsocks', routeName)
    await searchFor(page, 'TCP+UDP', routeName)
    await searchFor(page, 'E2E_TEST 用户备注出口', routeName)

    record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: new RegExp(routeName) })
    const inspector = graph.locator('.route-graph-inspector')
    await fieldRow(inspector, '协议 / 转发类型').getByRole('button').click()
    await inspector.getByLabel('协议 / 转发类型').fill('Reality 自定义')
    await inspector.getByLabel('协议 / 转发类型').press('Enter')
    await expect(fieldRow(inspector, '协议 / 转发类型')).toContainText('Reality 自定义')
    await expect(inspector.getByLabel('协议 / 转发类型')).toHaveCount(0)
    await fieldRow(inspector, '传输方式').getByRole('button').click()
    await inspector.getByLabel('传输方式').selectOption('TCP+UDP')
    await fieldRow(inspector, '传输方式').getByRole('button', { name: '保存' }).click()
    await expect(inspector.getByLabel('传输方式')).toHaveCount(0)
    await fieldRow(inspector, '面板').getByRole('button').click()
    await inspector.getByLabel('来源面板').fill('E2E_TEST 图内自由面板')
    await inspector.getByLabel('来源面板').press('Enter')
    await expect(inspector.getByLabel('来源面板')).toHaveCount(0)
    await expect(inspector).toContainText('Reality 自定义')
    await expect(inspector).toContainText('E2E_TEST 图内自由面板')
    await expect(fieldRow(inspector, '备注')).toContainText('E2E_TEST 用户备注甲')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-free-fields.png`, fullPage: false })
    await graph.getByRole('button', { name: '关闭关系图' }).click()

    await page.reload()
    record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record).toContainText('Reality 自定义')
    await expect(record).toContainText('E2E_TEST 图内自由面板')
    await expect(record).toContainText('E2E_TEST 用户备注甲')
    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
  })
})
