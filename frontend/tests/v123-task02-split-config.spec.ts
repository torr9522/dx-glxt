import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v123-task02'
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

async function addBaseStep(editor: Locator, role: string, name: string, address: string, port?: string) {
  await editor.locator('.add-step-control select').selectOption(role)
  await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
  const step = editor.locator('.route-step-editor .step-editor-card').last()
  await step.getByLabel('名称 *').fill(name)
  await step.getByLabel(role === 'ix' ? '域名' : 'IP / 地址').fill(address)
  if (port) await step.getByRole('spinbutton', { name: '端口' }).fill(port)
}

test.describe('v1.2.3 task 02 independent split configuration', () => {
  test('keeps AI/full-proxy output separate from the base route and graph path', async ({ page }, testInfo) => {
    test.setTimeout(90_000)
    await authenticate(page)
    const routeName = `E2E_TEST TASK02 ${testInfo.project.name}`
    const existing = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (await existing.isVisible().catch(() => false)) {
      if (!(await existing.getAttribute('class'))?.includes('expanded')) await existing.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await existing.getByRole('button', { name: '删除' }).click()
      await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
    }

    await page.getByRole('button', { name: '新建线路' }).first().click()
    await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
    let editor = page.getByRole('dialog', { name: '表单创建线路' })
    await editor.getByLabel('线路名称 *').fill(routeName)
    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST 广州入口')
    await entry.getByLabel('IP / 地址').fill('192.0.2.201')
    await entry.getByRole('spinbutton', { name: '端口' }).fill('32001')
    await addBaseStep(editor, 'ix', 'E2E_TEST 示例交换点 A', 'ix-task02.example.test')
    await addBaseStep(editor, 'landing', 'E2E_TEST 示例落地 E', '198.51.100.201', '443')

    const split = editor.locator('.split-config-editor')
    await split.getByLabel('分流模式').selectOption('ai')
    const output = split.locator('.split-output-card').last()
    await output.getByLabel('出口名称 *').fill('E2E_TEST 示例出口 A')
    await output.getByLabel('IP / 地址').fill('203.0.113.201')
    await output.getByRole('spinbutton', { name: '端口' }).fill('8443')
    await expect(editor.locator('.route-step-editor .step-editor-card')).toHaveCount(3)
    await expect(split.locator('.split-output-card')).toHaveCount(1)
    await editor.getByRole('button', { name: '预览线路' }).click()
    await expect(editor.getByLabel('线路创建预览')).toContainText('E2E_TEST 广州入口 → E2E_TEST 示例交换点 A → E2E_TEST 示例落地 E')
    await expect(editor.getByLabel('线路创建预览')).not.toContainText('E2E_TEST 示例出口 A')
    await editor.getByRole('button', { name: '确认创建线路' }).click()

    let record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.locator('.ordered-route-path .route-step')).toHaveCount(4)
    await expect(record.locator('.ordered-route-path')).toContainText('E2E_TEST 示例出口 A')
    await expect(record.locator('.route-split-summary')).toContainText('AI 分流')
    await expect(record.locator('.route-split-summary')).toContainText('203.0.113.201')
    await expect(record.locator('.route-split-summary')).toContainText('8443')

    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: new RegExp(routeName) })
    const graphData = await graph.getByRole('img', { name: '端口关系图' }).evaluate((element) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: { nodes: () => ArrayLike<{ data: (key: string) => string }>; edges: () => ArrayLike<{ data: (key: string) => string }> } } })._cyreg?.cy
      if (!cy) return null
      return {
        nodePurposes: Array.from(cy.nodes()).map((node) => node.data('purpose')),
        edgeTypes: Array.from(cy.edges()).map((edge) => edge.data('forward_type')),
      }
    })
    expect(graphData?.nodePurposes).toEqual(expect.arrayContaining(['前置', 'IX', '落地', '分流出口']))
    expect(graphData?.edgeTypes).toEqual(['route_step', 'route_step', 'ai'])
    await graph.getByRole('button', { name: '编辑整条线路' }).click()

    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    const editedSplit = editor.locator('.split-config-editor')
    await editedSplit.getByLabel('分流模式').selectOption('full_proxy')
    await editor.locator('.route-step-editor .step-editor-card').nth(2).getByLabel('IP / 地址').fill('198.51.100.202')
    await editedSplit.locator('.split-output-card').getByLabel('IP / 地址').fill('203.0.113.202')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await graph.getByRole('button', { name: '关闭关系图' }).click()

    await page.reload()
    record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.locator('.ordered-route-path')).toContainText('198.51.100.202')
    await expect(record.locator('.ordered-route-path')).toContainText('443')
    await expect(record.locator('.route-split-summary')).toContainText('全流量分流')
    await expect(record.locator('.route-split-summary')).toContainText('203.0.113.202')
    await expect(record.locator('.route-split-summary')).toContainText('8443')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-split-separated.png`, fullPage: true })

    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
  })
})
