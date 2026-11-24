import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v12x-task2'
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

async function openGraph(page: Page, routeText: string) {
  const record = page.locator('.business-route-record').filter({ hasText: routeText }).first()
  if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
  await record.getByRole('button', { name: '关系图' }).click()
  const dialog = page.getByRole('dialog', { name: /关系图/ })
  await expect(dialog).toBeVisible()
  return dialog
}

test.describe.serial('v1.2.x task 2 graph inline editor', () => {
  test('desktop edits route snapshots and relationships without leaving graph', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)
    let dialog = await openGraph(page, '[DEMO] 示例交换点 B → 示例区域 F')
    const inspector = dialog.locator('.route-graph-inspector')
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例入口 A' })).toBeVisible()
    await expect(inspector).toContainText('只保存到当前线路')

    await inspector.getByRole('button', { name: '编辑节点' }).click()
    await inspector.getByLabel('IP / 地址').fill('192.0.2.77')
    await inspector.getByRole('button', { name: '保存节点' }).click()
    await expect(inspector).toContainText('192.0.2.77')
    await expect(dialog.getByRole('img', { name: '端口关系图' })).toBeVisible()

    await inspector.getByRole('button', { name: /下游：.*示例交换点 B/ }).click()
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例交换点 B' })).toBeVisible()
    await inspector.getByRole('button', { name: '编辑节点' }).click()
    await inspector.getByLabel('备注').fill('E2E_TEST_GRAPH_IX_NOTE')
    await inspector.getByRole('button', { name: '保存节点' }).click()
    await expect(inspector).toContainText('E2E_TEST_GRAPH_IX_NOTE')

    await inspector.getByRole('button', { name: /下游：/ }).click()
    const landingName = await inspector.locator('h3').innerText()
    await inspector.getByRole('button', { name: '编辑节点' }).click()
    await inspector.getByLabel('节点名称 *').fill('E2E_TEST_CANCELLED_NAME')
    await inspector.getByRole('button', { name: '取消' }).click()
    await expect(inspector.getByRole('heading', { name: landingName })).toBeVisible()

    await inspector.getByRole('button', { name: '添加下游节点' }).click()
    await expect(inspector.getByText('编辑当前节点')).toBeVisible()
    await inspector.getByLabel('节点名称 *').fill('E2E_TEST 临时下游')
    await inspector.getByRole('button', { name: '保存节点' }).click()
    await expect(inspector.getByRole('heading', { name: 'E2E_TEST 临时下游' })).toBeVisible()
    page.once('dialog', (confirm) => confirm.accept())
    await inspector.getByRole('button', { name: '移除当前线路节点' }).click()
    await expect(inspector.getByRole('heading', { name: 'E2E_TEST 临时下游' })).toHaveCount(0)

    await page.screenshot({ path: `${evidenceDir}/task2-desktop-graph-inspector.png`, fullPage: false })
    await dialog.getByRole('button', { name: '关闭关系图' }).click()
    dialog = await openGraph(page, '[DEMO] 示例交换点 B → 示例区域 F')
    await expect(dialog.locator('.route-graph-inspector')).toContainText('192.0.2.77')
    await dialog.locator('.route-graph-inspector').getByRole('button', { name: /下游：.*示例交换点 B/ }).click()
    await expect(dialog.locator('.route-graph-inspector')).toContainText('E2E_TEST_GRAPH_IX_NOTE')
    await dialog.getByRole('button', { name: '关闭关系图' }).click()

    const other = await openGraph(page, '[DEMO] 示例交换点 B → ExampleCloud → 示例出口 A')
    await expect(other.locator('.route-graph-inspector')).not.toContainText('192.0.2.77')
    await other.getByRole('button', { name: '关闭关系图' }).click()
  })

  test('mobile inspector enters and cancels inline editing', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only')
    await authenticate(page)
    const dialog = await openGraph(page, '[DEMO] 示例交换点 B → 示例区域 F')
    const inspector = dialog.locator('.route-graph-inspector')
    await inspector.getByRole('button', { name: '编辑节点' }).tap()
    await expect(inspector.getByText('编辑当前节点')).toBeVisible()
    await expect(dialog.getByRole('img', { name: '端口关系图' })).toBeVisible()
    await page.screenshot({ path: `${evidenceDir}/task2-mobile-graph-editor.png`, fullPage: false })
    await inspector.getByRole('button', { name: '取消' }).tap()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
