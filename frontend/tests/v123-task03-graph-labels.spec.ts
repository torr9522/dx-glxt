import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v123-task03'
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

test.describe('v1.2.3 task 03 graph labels and inspector cleanup', () => {
  test('uses one label rule and keeps real graph edges without duplicate relationship controls', async ({ page }, testInfo) => {
    await authenticate(page)
    const routes = await page.evaluate(async () => {
      const response = await fetch('/api/business-routes', { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`Failed to load route fixture: ${response.status}`)
      return response.json()
    })
    await page.route(/\/api\/business-routes$/, async (route) => {
      const fixture = structuredClone(routes)
      const source = fixture[0]
      const template = source.steps[0]
      source.name = `E2E_TEST TASK03 ${testInfo.project.name}`
      source.path_summary = '标签规则隔离验收'
      source.split_mode = null
      source.split_outputs = []
      source.steps = [
        { ...template, id: 'label-1', position: 0, role: 'entry', role_label: '前置', label: '名称和地址', address: '192.0.2.31', domain: '', port: 23196 },
        { ...template, id: 'label-2', position: 1, role: 'ix', role_label: 'IX', label: '名称和无端口地址', address: '192.0.2.32', domain: '', port: null },
        { ...template, id: 'label-3', position: 2, role: 'other', role_label: '节点', label: '仅名称', address: '', domain: '', port: 33333 },
        { ...template, id: 'label-4', position: 3, role: 'landing', role_label: '落地', label: '', address: '198.51.100.34', domain: '', port: 443 },
        { ...template, id: 'label-5', position: 4, role: 'other', role_label: '节点', label: '', address: '', domain: '', port: 55555 },
      ]
      await route.fulfill({ status: 200, contentType: 'application/json', json: fixture })
    })
    await page.reload()

    const record = page.locator('.business-route-record').filter({ hasText: `E2E_TEST TASK03 ${testInfo.project.name}` }).first()
    await expect(record).toBeVisible()
    await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: /E2E_TEST TASK03.*关系图/ })
    const canvas = graph.getByRole('img', { name: '端口关系图' })
    await expect(canvas).toBeVisible()

    const graphData = await canvas.evaluate((element) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: { nodes: () => ArrayLike<{ data: (key: string) => string }>; edges: () => { length: number } } } })._cyreg?.cy
      return cy ? { labels: Array.from(cy.nodes()).map((node) => node.data('label')), edgeCount: cy.edges().length } : null
    })
    expect(graphData?.labels).toEqual([
      '名称和地址\n192.0.2.31:23196',
      '名称和无端口地址\n192.0.2.32',
      '仅名称',
      '198.51.100.34:443',
      '未命名节点',
    ])
    expect(graphData?.labels.some((label) => label.startsWith(':'))).toBe(false)
    expect(graphData?.edgeCount).toBe(4)
    await expect(graph).not.toContainText('直接关系')
    await expect(graph).not.toContainText('当前线路关系')
    await graph.locator('dt', { hasText: 'IP / 地址' }).locator('..').getByRole('button').click()
    await expect(graph.getByLabel('IP / 地址')).toBeVisible()
    await graph.getByRole('button', { name: '取消' }).click()
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-labels-and-clean-inspector.png`, fullPage: false })
    await graph.getByRole('button', { name: '关闭关系图' }).click()
  })
})
