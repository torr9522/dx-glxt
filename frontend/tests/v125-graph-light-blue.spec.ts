import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v125-graph-light-blue'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

function routeRow(page: Page, routeName: string): Locator {
  return page.locator('.business-route-record').filter({ hasText: routeName }).first()
}

async function openIdentityLibrary(page: Page) {
  await page.locator('a[href="/manage"]:visible').click()
  await page.locator('.manager-tabs button').filter({ hasText: 'IP 识别库' }).click()
  await expect(page.getByRole('heading', { name: 'IP 识别库管理' })).toBeVisible()
}

async function createIdentity(page: Page, ip: string, serverName: string) {
  await page.getByRole('button', { name: '新增IP 识别库' }).click()
  const modal = page.locator('.data-modal')
  await modal.getByLabel('IP 地址 *').fill(ip)
  await modal.getByLabel('服务器名称 *').fill(serverName)
  await modal.getByRole('button', { name: '保存记录' }).click()
  await expect(modal).toBeHidden()
}

async function graphSnapshot(canvas: Locator) {
  return canvas.evaluate((element) => {
    const cy = (element as HTMLElement & { _cyreg?: { cy?: any } })._cyreg?.cy
    if (!cy) return null
    return {
      nodes: cy.nodes().map((node: any) => ({
        id: node.id(),
        label: String(node.data('label')),
        background: node.style('background-color'),
        border: node.style('border-color'),
        color: node.style('color'),
        width: node.style('width'),
        height: node.style('height'),
        classes: String(node.classes()),
        position: node.renderedPosition(),
      })),
      edges: cy.edges().map((edge: any) => ({
        line: edge.style('line-color'),
        arrow: edge.style('target-arrow-color'),
        color: edge.style('color'),
      })),
    }
  })
}

function rgb(hex: string) {
  const value = hex.replace('#', '')
  return `rgb(${Number.parseInt(value.slice(0, 2), 16)},${Number.parseInt(value.slice(2, 4), 16)},${Number.parseInt(value.slice(4, 6), 16)})`
}

function compactColor(value: string) {
  return value.replaceAll(' ', '').toLowerCase()
}

test.describe('v1.2.5 light-blue relationship graph palette', () => {
  test('keeps graph interactions while applying default, hover, selected and edge colors', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const routeName = `E2E_TEST V125 BLUE ${testInfo.project.name}`
    const mappedIp = mobile ? '198.51.100.225' : '198.51.100.224'
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })

    await authenticate(page)
    await openIdentityLibrary(page)
    const staleIdentity = page.locator('.record-row').filter({ hasText: mappedIp })
    if (await staleIdentity.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await staleIdentity.getByRole('button', { name: '删除' }).click()
    }
    await createIdentity(page, mappedIp, 'E2E_TEST 浅蓝节点服务器')

    await page.locator('a[href="/routes"]:visible').click()
    const staleRoute = routeRow(page, routeName)
    if (await staleRoute.count()) {
      if (!(await staleRoute.getAttribute('class'))?.includes('expanded')) await staleRoute.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await staleRoute.getByRole('button', { name: '删除' }).click()
    }
    await page.getByRole('button', { name: '新建线路' }).first().click()
    await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
    const editor = page.getByRole('dialog', { name: '表单创建线路' })
    await editor.getByLabel('线路名称 *').fill(routeName)
    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('浅蓝入口')
    await entry.getByLabel('IP / 地址').fill(mappedIp)
    await entry.getByRole('spinbutton', { name: '端口' }).fill('26698')
    await editor.locator('.add-step-control select').selectOption('ix')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const ix = editor.locator('.route-step-editor .step-editor-card').nth(1)
    await ix.getByLabel('名称 *').fill('浅蓝 IX')
    await ix.getByLabel('IP / 地址').fill('192.0.2.125')
    await ix.getByRole('spinbutton', { name: '端口' }).fill('34703')
    await editor.locator('.add-step-control select').selectOption('landing')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const landing = editor.locator('.route-step-editor .step-editor-card').nth(2)
    await landing.getByLabel('名称 *').fill('浅蓝落地')
    await landing.getByLabel('IP / 地址').fill('203.0.113.125')
    await landing.getByRole('spinbutton', { name: '端口' }).fill('443')
    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()

    const record = routeRow(page, routeName)
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: `${routeName} 关系图` })
    const canvas = graph.getByRole('img', { name: '端口关系图' })
    await expect(canvas).toBeVisible()

    const initial = await graphSnapshot(canvas)
    expect(initial).not.toBeNull()
    expect(initial!.nodes).toHaveLength(3)
    expect(initial!.edges).toHaveLength(2)
    for (const node of initial!.nodes) {
      expect(compactColor(node.background)).toBe(rgb('#DBEAFE'))
      expect(compactColor(node.border)).toBe(node.label.startsWith('浅蓝入口') ? rgb('#60A5FA') : rgb('#93C5FD'))
      expect(compactColor(node.color)).toBe(rgb('#1E3A5F'))
    }
    for (const edge of initial!.edges) {
      expect(compactColor(edge.line)).toBe(rgb('#94A3B8'))
      expect(compactColor(edge.arrow)).toBe(rgb('#64748B'))
      expect(compactColor(edge.color)).toBe(rgb('#64748B'))
    }
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-default.png`, fullPage: false })

    const first = initial!.nodes[0]
    if (!mobile) {
      await canvas.hover({ position: first.position })
      await expect(graph.locator('.graph-ip-identity-tooltip')).toContainText('E2E_TEST 浅蓝节点服务器')
      const hovered = await graphSnapshot(canvas)
      expect(hovered!.nodes[0].classes).toContain('hovered')
      expect(compactColor(hovered!.nodes[0].background)).toBe(rgb('#EFF6FF'))
      expect(compactColor(hovered!.nodes[0].border)).toBe(rgb('#60A5FA'))
      await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-hover.png`, fullPage: false })
    } else {
      await canvas.tap({ position: first.position })
      await expect(graph.locator('.graph-ip-identity-tooltip')).toContainText('E2E_TEST 浅蓝节点服务器')
      await graph.getByRole('heading', { name: routeName }).tap()
      await expect(graph.locator('.graph-ip-identity-tooltip')).toHaveCount(0)
    }

    const second = initial!.nodes[1]
    if (mobile) await canvas.tap({ position: second.position })
    else await canvas.click({ position: second.position })
    await expect(graph.getByRole('heading', { name: '浅蓝 IX' })).toBeVisible()
    const selected = await graphSnapshot(canvas)
    const selectedNode = selected!.nodes.find((node: any) => node.label.startsWith('浅蓝 IX'))!
    expect(selectedNode.classes).toContain('selected')
    expect(compactColor(selectedNode.background)).toBe(rgb('#2563EB'))
    expect(compactColor(selectedNode.border)).toBe(rgb('#1D4ED8'))
    expect(compactColor(selectedNode.color)).toBe(rgb('#FFFFFF'))
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-selected.png`, fullPage: false })

    if (mobile) await canvas.tap({ position: first.position })
    else await canvas.click({ position: first.position })
    await expect(graph.getByRole('heading', { name: '浅蓝入口' })).toBeVisible()
    const switched = await graphSnapshot(canvas)
    expect(switched!.nodes.find((node: any) => node.label.startsWith('浅蓝入口'))!.classes).toContain('selected')
    expect(switched!.nodes.find((node: any) => node.label.startsWith('浅蓝 IX'))!.classes).not.toContain('selected')
    await expect(graph.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    await graph.getByRole('button', { name: '关闭关系图' }).click()
    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await openIdentityLibrary(page)
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.record-row').filter({ hasText: mappedIp }).getByRole('button', { name: '删除' }).click()
    expect(consoleErrors).toEqual([])
    await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n') || 'No console errors', contentType: 'text/plain' })
  })
})
