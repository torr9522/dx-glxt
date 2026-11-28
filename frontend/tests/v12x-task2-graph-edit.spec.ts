import { expect, test, type Locator, type Page } from '@playwright/test'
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

async function graphPositions(dialog: Locator) {
  return dialog.locator('.graph-canvas').evaluate((element) => {
    const cy = (element as HTMLElement & { _cyreg?: { cy?: { nodes: () => ArrayLike<{ id: () => string; renderedPosition: () => { x: number; y: number } }> } } })._cyreg?.cy
    return cy ? Array.from(cy.nodes()).map((node) => ({ id: node.id(), ...node.renderedPosition() })) : []
  })
}

async function selectGraphNode(page: Page, dialog: Locator, id: string, touch = false) {
  const canvas = dialog.locator('.graph-canvas')
  const box = await canvas.boundingBox()
  const position = (await graphPositions(dialog)).find((item) => item.id === id)
  expect(box).not.toBeNull()
  expect(position).toBeTruthy()
  if (!box || !position) return
  if (touch) await page.touchscreen.tap(box.x + position.x, box.y + position.y)
  else await page.mouse.click(box.x + position.x, box.y + position.y)
}

function fieldRow(inspector: Locator, label: string) {
  return inspector.locator('dt', { hasText: label }).locator('..')
}

test.describe.serial('v1.2.x task 2 graph inline editor', () => {
  test('desktop edits route snapshots and relationships without leaving graph', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)
    let dialog = await openGraph(page, '[DEMO] 示例交换点 B → 示例区域 F')
    const inspector = dialog.locator('.route-graph-inspector')
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例入口 A' })).toBeVisible()
    await expect(inspector).toContainText('只保存到当前线路')

    const graphCanvas = dialog.locator('.graph-canvas')
    const graphBox = await graphCanvas.boundingBox()
    const initialPositions = await graphPositions(dialog)
    const dragged = initialPositions.at(-1)
    expect(graphBox).not.toBeNull()
    expect(dragged).toBeTruthy()
    if (graphBox && dragged) {
      await page.mouse.move(graphBox.x + dragged.x, graphBox.y + dragged.y)
      await page.mouse.down()
      await page.mouse.move(graphBox.x + dragged.x + 45, graphBox.y + dragged.y + 55, { steps: 8 })
      await page.mouse.up()
    }
    const draggedPositions = await graphPositions(dialog)
    const moved = draggedPositions.find((item) => item.id === dragged?.id)
    expect(Math.abs((moved?.x || 0) - (dragged?.x || 0)) + Math.abs((moved?.y || 0) - (dragged?.y || 0))).toBeGreaterThan(30)

    await expect(inspector.getByRole('button', { name: '编辑节点' })).toHaveCount(0)
    await inspector.getByRole('button', { name: '[DEMO] 示例入口 A' }).click()
    await inspector.getByLabel('名称').fill('[DEMO] 示例入口 A直编')
    await inspector.getByLabel('名称').press('Enter')
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例入口 A直编' })).toBeVisible()
    await fieldRow(inspector, 'IP / 地址').getByRole('button').click()
    await inspector.getByLabel('IP / 地址').fill('192.0.2.77')
    await inspector.getByLabel('IP / 地址').press('Enter')
    await expect(inspector).toContainText('192.0.2.77')
    await fieldRow(inspector, '端口').getByRole('button').click()
    await inspector.getByLabel('端口').fill('18003')
    await inspector.getByLabel('端口').press('Enter')
    await expect(fieldRow(inspector, '端口')).toContainText('18003')
    await fieldRow(inspector, '协议 / 转发类型').getByRole('button').click()
    await inspector.getByLabel('协议 / 转发类型').fill('自定义转发')
    await inspector.getByLabel('协议 / 转发类型').press('Enter')
    await expect(fieldRow(inspector, '协议 / 转发类型')).toContainText('自定义转发')
    await fieldRow(inspector, '传输方式').getByRole('button').click()
    await inspector.getByLabel('传输方式').selectOption('TCP+UDP')
    await fieldRow(inspector, '传输方式').getByRole('button', { name: '保存' }).click()
    await expect(fieldRow(inspector, '传输方式')).toContainText('TCP+UDP')
    await expect(dialog.getByRole('img', { name: '端口关系图' })).toBeVisible()
    const savedPositions = await graphPositions(dialog)
    const preserved = savedPositions.find((item) => item.id === dragged?.id)
    expect(Math.abs((preserved?.x || 0) - (moved?.x || 0))).toBeLessThan(2)
    expect(Math.abs((preserved?.y || 0) - (moved?.y || 0))).toBeLessThan(2)

    await expect(inspector).not.toContainText('直接关系')
    await expect(inspector).not.toContainText('当前线路关系')
    await selectGraphNode(page, dialog, 'route-graph-step-1')
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例交换点 B' })).toBeVisible()
    await expect(dialog.locator('.graph-canvas').evaluate((element) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: { nodes: (selector: string) => { id: () => string } } } })._cyreg?.cy
      return cy?.nodes('.selected').id()
    })).resolves.toBe('route-graph-step-1')
    await fieldRow(inspector, '备注').getByRole('button').click()
    await inspector.getByLabel('备注').fill('E2E_TEST_GRAPH_IX_NOTE')
    await fieldRow(inspector, '备注').getByRole('button', { name: '保存' }).click()
    await expect(inspector).toContainText('E2E_TEST_GRAPH_IX_NOTE')

    await selectGraphNode(page, dialog, 'route-graph-step-2')
    const landingName = await inspector.locator('h3').innerText()
    await inspector.locator('h3 button').click()
    await inspector.getByLabel('名称').fill('E2E_TEST_CANCELLED_NAME')
    await fieldRow(inspector, '名称').getByRole('button', { name: '取消' }).click()
    await expect(inspector.getByRole('heading', { name: landingName })).toBeVisible()

    await fieldRow(inspector, '域名').getByRole('button').click()
    await inspector.getByLabel('域名').fill('unsaved.example.test')
    page.once('dialog', (confirm) => confirm.dismiss())
    await dialog.getByRole('button', { name: '关闭关系图' }).click()
    await expect(dialog).toBeVisible()
    await inspector.getByLabel('域名').press('Escape')
    await expect(inspector.getByLabel('域名')).toHaveCount(0)

    await page.route('**/api/business-routes/**', (route) => route.request().method() === 'PUT'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: '隔离保存失败' }) })
      : route.fallback())
    await fieldRow(inspector, '别名').getByRole('button').click()
    await inspector.getByLabel('别名').fill('E2E_TEST_RETAINED_INPUT')
    await fieldRow(inspector, '别名').getByRole('button', { name: '保存' }).click()
    await expect(inspector.getByText('隔离保存失败')).toBeVisible()
    await expect(inspector.getByLabel('别名')).toHaveValue('E2E_TEST_RETAINED_INPUT')
    await page.unroute('**/api/business-routes/**')
    await fieldRow(inspector, '别名').getByRole('button', { name: '保存' }).click()
    await expect(inspector).toContainText('E2E_TEST_RETAINED_INPUT')

    await selectGraphNode(page, dialog, 'route-graph-step-1')
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例交换点 B' })).toBeVisible()
    await selectGraphNode(page, dialog, 'route-graph-step-2')
    await expect(inspector.getByRole('heading', { name: landingName })).toBeVisible()

    await page.screenshot({ path: `${evidenceDir}/task2-desktop-graph-inspector.png`, fullPage: false })
    await dialog.getByRole('button', { name: '关闭关系图' }).click()
    dialog = await openGraph(page, '[DEMO] 示例交换点 B → 示例区域 F')
    await expect(dialog.locator('.route-graph-inspector')).toContainText('192.0.2.77')
    await selectGraphNode(page, dialog, 'route-graph-step-1')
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
    await fieldRow(inspector, 'IP / 地址').getByRole('button').tap()
    await expect(inspector.getByLabel('IP / 地址')).toBeVisible()
    await expect(dialog.getByRole('img', { name: '端口关系图' })).toBeVisible()
    await page.screenshot({ path: `${evidenceDir}/task2-mobile-graph-editor.png`, fullPage: false })
    await inspector.getByLabel('IP / 地址').fill('192.0.2.250')
    await fieldRow(inspector, 'IP / 地址').getByRole('button', { name: '取消' }).tap()
    await expect(inspector).not.toContainText('192.0.2.250')
    await selectGraphNode(page, dialog, 'route-graph-step-1', true)
    await expect(inspector.getByRole('heading', { name: '[DEMO] 示例交换点 B' })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
