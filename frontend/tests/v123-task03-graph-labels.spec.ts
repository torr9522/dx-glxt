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
    await page.route(/\/api\/ip-identities$/, (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: [{ id: 'identity-label-test', ip_address: '192.0.2.31', server_name: 'E2E_TEST 标签归属服务器' }],
    }))
    await page.route(/\/api\/business-routes$/, async (route) => {
      const fixture = structuredClone(routes)
      const source = fixture[0]
      const template = source.steps[0]
      source.name = `E2E_TEST TASK03 ${testInfo.project.name}`
      source.path_summary = '标签规则隔离验收'
      source.split_mode = 'ai'
      source.steps = [
        { ...template, id: 'label-1', position: 0, role: 'entry', role_label: '前置', label: '较长前置入口名称用于换行验证', address: '192.0.2.31', normalized_ip: '192.0.2.31', domain: '', port: 23196 },
        { ...template, id: 'label-2', position: 1, role: 'ix', role_label: 'IX', label: 'IX 无端口', address: '192.0.2.32', normalized_ip: '192.0.2.32', domain: '', port: null },
        { ...template, id: 'label-3', position: 2, role: 'landing', role_label: '落地', label: '域名落地', address: '', normalized_ip: null, domain: 'edge.example.test', port: 443 },
        { ...template, id: 'label-4', position: 3, role: 'other', role_label: '节点', label: '仅名称和端口', address: '', normalized_ip: null, domain: '', port: 33333 },
        { ...template, id: 'label-5', position: 4, role: 'other', role_label: '节点', label: '', address: '', normalized_ip: null, domain: '', port: null },
      ]
      source.split_outputs = [{
        ...template,
        id: 'label-output-1',
        position: 0,
        landing_position: 2,
        label: '分流出口',
        address: '198.51.100.34',
        normalized_ip: '198.51.100.34',
        domain: '',
        port: 10658,
      }]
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
      const cy = (element as HTMLElement & { _cyreg?: { cy?: any } })._cyreg?.cy
      return cy ? {
        nodes: cy.nodes().map((node: any) => ({
          label: String(node.data('label')),
          displayLabel: String(node.data('display_label')),
          addressLabel: String(node.data('address_label')),
          portLabel: String(node.data('port_label')),
          position: node.renderedPosition(),
        })),
        edgeCount: cy.edges().length,
      } : null
    })
    expect(graphData?.nodes.map((node: { label: string }) => node.label)).toEqual([
      '较长前置入口名称用于换行验证\n192.0.2.31\n端口 23196',
      'IX 无端口\n192.0.2.32',
      '域名落地\nedge.example.test\n端口 443',
      '仅名称和端口\n端口 33333',
      '未命名节点',
      '分流出口\n198.51.100.34\n端口 10658',
    ])
    expect(graphData?.nodes.map((node: { addressLabel: string; portLabel: string }) => [node.addressLabel, node.portLabel])).toEqual([
      ['192.0.2.31', '端口 23196'],
      ['192.0.2.32', ''],
      ['edge.example.test', '端口 443'],
      ['', '端口 33333'],
      ['', ''],
      ['198.51.100.34', '端口 10658'],
    ])
    for (const node of graphData?.nodes || []) {
      expect(node.label).not.toContain('ⓘ')
      expect(node.label).not.toMatch(/(?:\d{1,3}\.){3}\d{1,3}:\d+/)
      const displayAddress = node.displayLabel.split('\n').find((line: string) => line === node.addressLabel)
      if (node.addressLabel) {
        expect(displayAddress).toBe(node.addressLabel)
        expect(displayAddress).not.toContain('\u200b')
      }
    }
    expect(graphData?.nodes).toHaveLength(6)
    expect(graphData?.edgeCount).toBe(5)
    await expect(graph).not.toContainText('直接关系')
    await expect(graph).not.toContainText('当前线路关系')
    let firstNodePosition = graphData!.nodes[0].position
    if (testInfo.project.name === 'mobile-chromium') {
      firstNodePosition = await canvas.evaluate((element) => {
        const cy = (element as HTMLElement & { _cyreg?: { cy?: any } })._cyreg?.cy
        cy.panBy({ y: 120 })
        return cy.nodes()[0].renderedPosition()
      })
      await canvas.tap({ position: firstNodePosition })
    } else {
      await canvas.hover({ position: firstNodePosition })
    }
    await expect(graph.locator('.graph-ip-identity-tooltip')).toContainText('E2E_TEST 标签归属服务器')
    await expect(graph.getByRole('button', { name: '查看 IP 身份：192.0.2.31' })).toBeVisible()
    await graph.getByRole('button', { name: '192.0.2.31', exact: true }).click()
    await expect(graph.getByLabel('IP / 地址')).toBeVisible()
    await graph.getByRole('button', { name: '取消' }).click()
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-labels-and-clean-inspector.png`, fullPage: false })
    await graph.getByRole('button', { name: '编辑整条线路' }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(editor).toBeVisible()
    await editor.getByRole('button', { name: '关闭完整线路编辑器' }).click()
  })
})
