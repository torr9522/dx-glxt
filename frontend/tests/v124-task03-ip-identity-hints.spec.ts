import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v124-task03'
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

async function addIdentity(page: Page, ip: string, name: string) {
  await page.getByRole('button', { name: '新增IP 识别库' }).click()
  const modal = page.locator('.data-modal')
  await modal.getByLabel('IP 地址 *').fill(ip)
  await modal.getByLabel('服务器名称 *').fill(name)
  await modal.getByRole('button', { name: '保存记录' }).click()
  await expect(modal).toBeHidden()
}

async function revealHint(page: Page, trigger: Locator, mobile: boolean) {
  if (mobile) await trigger.click()
  else await trigger.hover()
  await expect(page.locator('.ip-identity-tooltip')).toBeVisible()
}

async function search(page: Page, query: string) {
  const form = page.getByRole('search')
  await form.getByLabel('搜索业务线路').fill(query)
  await form.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.locator('.active-query')).toContainText(query)
}

test.describe('v1.2.4 task 03 hidden IP identity hints', () => {
  test('keeps names hidden while tooltips and search follow the global mapping', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const routeName = `E2E_TEST V124 TASK03 ${testInfo.project.name}`
    const mappedIp = '192.0.2.121'
    const unmappedIp = mobile ? '198.51.100.241' : '198.51.100.240'
    const consoleMessages: string[] = []
    page.on('console', (message) => consoleMessages.push(`${message.type()}: ${message.text()}`))

    await authenticate(page)
    await openIdentityLibrary(page)
    const staleIdentity = page.locator('.record-row').filter({ hasText: mappedIp })
    if (await staleIdentity.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await staleIdentity.getByRole('button', { name: '删除' }).click()
    }
    await page.locator('a[href="/routes"]:visible').click()
    const stale = routeRow(page, routeName)
    if (await stale.count()) {
      if (!(await stale.getAttribute('class'))?.includes('expanded')) await stale.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await stale.getByRole('button', { name: '删除' }).click()
    }

    await page.getByRole('button', { name: '新建线路' }).first().click()
    await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
    const editor = page.getByRole('dialog', { name: '表单创建线路' })
    await editor.getByLabel('线路名称 *').fill(routeName)
    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST ExampleCloud 入口')
    await entry.getByLabel('IP / 地址').fill(mappedIp)
    await entry.getByRole('spinbutton', { name: '端口' }).fill('33773')
    await editor.locator('.add-step-control select').selectOption('landing')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const landing = editor.locator('.route-step-editor .step-editor-card').nth(1)
    await landing.getByLabel('名称 *').fill('E2E_TEST 未登记落地')
    await landing.getByLabel('IP / 地址').fill(unmappedIp)
    await landing.getByRole('spinbutton', { name: '端口' }).fill('443')
    await editor.getByLabel('分流模式').selectOption('ai')
    await editor.getByRole('button', { name: '添加出口' }).click()
    const output = editor.locator('.split-output-card')
    await output.getByLabel('出口名称 *').fill('E2E_TEST 映射出口')
    await output.getByLabel('IP / 地址').fill(mappedIp)
    await output.getByRole('spinbutton', { name: '端口' }).fill('51074')
    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()

    let record = routeRow(page, routeName)
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })).toHaveCount(0)

    await openIdentityLibrary(page)
    const oldIdentity = page.locator('.record-row').filter({ hasText: mappedIp })
    if (await oldIdentity.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await oldIdentity.getByRole('button', { name: '删除' }).click()
    }
    await addIdentity(page, mappedIp, 'example server alpha')
    await page.locator('a[href="/routes"]:visible').click()
    record = routeRow(page, routeName)
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    const hints = record.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })
    await expect(hints).toHaveCount(2)
    await expect(record.getByRole('button', { name: `查看 IP 身份：${unmappedIp}` })).toHaveCount(0)
    await expect(record).not.toContainText('example server alpha')
    await revealHint(page, hints.first(), mobile)
    await expect(page.locator('.ip-identity-tooltip')).toContainText('example server alpha')
    await expect(page.locator('.ip-identity-tooltip')).toContainText(mappedIp)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-route-tooltip.png`, fullPage: true })
    if (mobile) await record.locator('.route-detail-toolbar').click()
    else await record.getByRole('button', { name: '关系图' }).hover()
    await expect(page.locator('.ip-identity-tooltip')).toHaveCount(0)

    await search(page, 'example server alpha')
    await expect(routeRow(page, routeName)).toBeVisible()
    await expect(routeRow(page, routeName).locator('.route-hit-row')).toContainText(mappedIp)
    await expect(routeRow(page, routeName).locator('.route-hit-row')).not.toContainText('example server alpha')
    await page.getByRole('button', { name: '返回全部线路' }).click()

    record = routeRow(page, routeName)
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: `${routeName} 关系图` })
    const canvas = graph.getByRole('img', { name: '端口关系图' })
    const mappedNode = await canvas.evaluate((element, targetIp) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: any } })._cyreg?.cy
      const matches = cy?.nodes().filter((item: any) => String(item.data('label')).includes(targetIp))
      const node = matches?.[matches.length - 1]
      return node ? { label: String(node.data('label')), position: node.renderedPosition() } : null
    }, mappedIp)
    expect(mappedNode?.label).toContain('ⓘ')
    expect(mappedNode?.label).not.toContain('example server alpha')
    if (mobile) await canvas.tap({ position: mappedNode!.position })
    else await canvas.hover({ position: mappedNode!.position })
    await expect(graph.locator('.graph-ip-identity-tooltip')).toContainText('example server alpha')
    if (mobile) await graph.getByRole('heading', { name: routeName }).tap()
    else await graph.getByRole('button', { name: '编辑整条线路' }).hover()
    await expect(graph.locator('.graph-ip-identity-tooltip')).toHaveCount(0)
    const inspectorHint = graph.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })
    await expect(inspectorHint).toBeVisible()
    await revealHint(page, inspectorHint, mobile)
    await expect(page.locator('.ip-identity-tooltip')).toContainText('example server alpha')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-graph-tooltip.png`, fullPage: true })
    await graph.getByRole('button', { name: '编辑整条线路' }).click()
    const wholeEditor = page.getByRole('dialog', { name: `编辑完整线路：${routeName}` })
    const editorHints = wholeEditor.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })
    await expect(editorHints).toHaveCount(2)
    await editorHints.first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-editor-hints.png`, fullPage: true })
    await wholeEditor.getByRole('button', { name: '关闭完整线路编辑器' }).click()
    await expect(graph).toBeVisible()
    await graph.getByRole('button', { name: '关闭关系图' }).click()

    await openIdentityLibrary(page)
    await page.locator('.record-row').filter({ hasText: mappedIp }).getByRole('button', { name: '编辑' }).click()
    const identityEditor = page.locator('.data-modal')
    await identityEditor.getByLabel('服务器名称 *').fill('E2E_TEST ExampleCloud server')
    await identityEditor.getByRole('button', { name: '保存记录' }).click()
    await page.locator('a[href="/routes"]:visible').click()
    record = routeRow(page, routeName)
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await revealHint(page, record.getByRole('button', { name: `查看 IP 身份：${mappedIp}` }).first(), mobile)
    await expect(page.locator('.ip-identity-tooltip')).toContainText('E2E_TEST ExampleCloud server')
    if (mobile) await record.locator('.route-detail-toolbar').click()
    else await record.getByRole('button', { name: '关系图' }).hover()
    await search(page, 'E2E_TEST ExampleCloud server')
    await expect(routeRow(page, routeName)).toBeVisible()
    await page.getByRole('button', { name: '返回全部线路' }).click()

    await openIdentityLibrary(page)
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.record-row').filter({ hasText: mappedIp }).getByRole('button', { name: '删除' }).click()
    await page.locator('a[href="/routes"]:visible').click()
    record = routeRow(page, routeName)
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record).toContainText(mappedIp)
    await expect(record.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })).toHaveCount(0)

    await openIdentityLibrary(page)
    await addIdentity(page, mappedIp, 'example server alpha')
    await page.locator('a[href="/routes"]:visible').click()
    record = routeRow(page, routeName)
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.getByRole('button', { name: `查看 IP 身份：${mappedIp}` })).toHaveCount(2)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-hidden-ip-hints.png`, fullPage: true })

    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await openIdentityLibrary(page)
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.record-row').filter({ hasText: mappedIp }).getByRole('button', { name: '删除' }).click()
    await testInfo.attach('browser-console', { body: consoleMessages.join('\n') || 'No console messages', contentType: 'text/plain' })
  })
})
