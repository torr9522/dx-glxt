import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v12x-task4'
const username = process.env.DX_GLXT_TEST_USERNAME || 'e2e_admin'
const password = process.env.DX_GLXT_TEST_PASSWORD_FILE
  ? readFileSync(process.env.DX_GLXT_TEST_PASSWORD_FILE, 'utf8').trim()
  : 'E2E-only-password-8472'
mkdirSync(evidenceDir, { recursive: true })

const formRouteName = 'E2E_TEST 双模式表单线路'
const graphRouteName = 'E2E_TEST 双模式关系图线路'
const testPersonNames = ['E2E_TEST 双模式用户A', 'E2E_TEST 双模式用户B']

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function cleanupExistingRoutes(page: Page) {
  const searchbox = page.getByRole('searchbox', { name: '搜索业务线路' })
  for (const routeName of [formRouteName, graphRouteName]) {
    await searchbox.fill(routeName)
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    const record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (await record.isVisible().catch(() => false)) await deleteVisibleRoute(page, routeName)
    await page.getByRole('button', { name: '返回全部线路' }).click()
  }
}

async function chooseCreationMode(page: Page, mode: '表单创建' | '关系图创建') {
  await page.getByRole('button', { name: '新建线路' }).first().click()
  const chooser = page.getByRole('dialog', { name: '选择新建线路方式' })
  await expect(chooser).toContainText('同一份业务线路数据')
  await chooser.getByRole('button', { name: new RegExp(mode) }).click()
}

async function addFormStep(modal: Locator, role: string, name: string, address: string, port?: string) {
  await modal.locator('.add-step-control select').selectOption(role)
  await modal.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
  const step = modal.locator('.step-editor-card').last()
  await step.getByLabel('名称 *').fill(name)
  await step.getByLabel(role === 'ix' ? '域名' : 'IP / 地址').fill(address)
  if (port) await step.getByRole('spinbutton', { name: '端口' }).fill(port)
}

async function createWithForm(page: Page) {
  await chooseCreationMode(page, '表单创建')
  const modal = page.getByRole('dialog', { name: '表单创建线路' })
  await modal.getByLabel('线路名称 *').fill(formRouteName)
  await modal.getByLabel('到期时间').fill('2028-01-02')
  await modal.getByLabel('标签').fill('E2E_TEST, 双模式')
  await modal.getByLabel('线路备注').fill('E2E_TEST 表单创建备注')
  await modal.getByLabel('快速新增使用者').fill('E2E_TEST 双模式用户A')
  const first = modal.locator('.step-editor-card').first()
  await first.getByLabel('名称 *').fill('E2E_TEST 示例入口A')
  await first.getByLabel('IP / 地址').fill('192.0.2.141')
  await first.getByRole('spinbutton', { name: '端口' }).fill('24101')
  await addFormStep(modal, 'ix', 'E2E_TEST 示例交换点 B-A', 'qix-a.example.test')
  await addFormStep(modal, 'landing', 'E2E_TEST 示例落地 EA', '198.51.100.141', '443')
  const split = modal.locator('.split-config-editor')
  await split.getByLabel('分流模式').selectOption('ai')
  const output = split.locator('.split-output-card').last()
  await output.getByLabel('出口名称 *').fill('E2E_TEST 香港出口A')
  await output.getByLabel('IP / 地址').fill('203.0.113.141')
  await output.getByRole('spinbutton', { name: '端口' }).fill('8443')
  await modal.getByRole('button', { name: '预览线路' }).click()
  await expect(modal.getByLabel('线路创建预览')).toContainText('示例入口A → E2E_TEST 示例交换点 B-A → E2E_TEST 示例落地 EA')
  await page.screenshot({ path: `${evidenceDir}/task4-desktop-form-preview.png`, fullPage: false })
  await modal.getByRole('button', { name: '确认创建线路' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: formRouteName })).toBeVisible()
}

async function addGraphNode(dialog: Locator, role: '前置' | 'IX' | '落地', name: string, address: string, port?: string) {
  await dialog.locator('.graph-create-toolbar').getByRole('button', { name: role, exact: true }).click()
  const inspector = dialog.locator('.graph-create-inspector')
  await inspector.getByLabel('名称 *', { exact: true }).fill(name)
  await inspector.getByLabel(role === 'IX' ? '域名' : 'IP / 地址').fill(address)
  if (port) await inspector.getByRole('spinbutton', { name: '端口' }).fill(port)
}

async function createWithGraph(page: Page) {
  await chooseCreationMode(page, '关系图创建')
  const dialog = page.getByRole('dialog', { name: '关系图创建线路' })
  const inspector = dialog.locator('.graph-create-inspector')
  await inspector.getByLabel('线路名称 *').fill(graphRouteName)
  await inspector.getByLabel('到期时间').fill('2028-02-03')
  await inspector.getByLabel('线路备注').fill('E2E_TEST 关系图创建备注')
  await inspector.getByLabel('快速新增使用者').fill('E2E_TEST 双模式用户B')

  await addGraphNode(dialog, '前置', 'E2E_TEST 示例入口B', '192.0.2.151', '25101')
  await addGraphNode(dialog, 'IX', 'E2E_TEST 示例交换点 B-B', 'qix-b.example.test')
  await addGraphNode(dialog, '落地', 'E2E_TEST 示例落地 EB', '198.51.100.151', '443')
  const split = inspector.locator('.graph-split-config')
  await split.getByLabel('分流模式').selectOption('ai')
  await split.getByRole('button', { name: '添加出口' }).click()
  const output = split.locator('.graph-split-output').last()
  await output.getByLabel('出口名称 *').fill('E2E_TEST 香港出口B')
  await output.getByLabel('IP / 地址').fill('203.0.113.151')
  await output.getByRole('spinbutton', { name: '端口' }).fill('9443')

  await expect(dialog.getByRole('img', { name: '端口关系图' })).toBeVisible()
  for (const targetName of ['E2E_TEST 示例入口B', 'E2E_TEST 示例交换点 B-B']) {
    await dialog.getByRole('button', { name: `选择节点 ${targetName}` }).click()
    await inspector.getByRole('button', { name: '建立连线' }).click()
  }
  await dialog.getByRole('button', { name: '自动布局' }).click()
  await dialog.getByRole('button', { name: '适配全部节点' }).click()
  await inspector.getByRole('button', { name: '预览并检查' }).click()
  await expect(inspector).toContainText('节点4')
  await expect(inspector).toContainText('连线3')
  await page.screenshot({ path: `${evidenceDir}/task4-desktop-graph-preview.png`, fullPage: false })
  await inspector.getByRole('button', { name: '确认创建线路' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: graphRouteName })).toBeVisible()
}

async function searchAndOpen(page: Page, query: string) {
  const searchbox = page.getByRole('searchbox', { name: '搜索业务线路' })
  await searchbox.fill(query)
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  const record = page.locator('.business-route-record').filter({ hasText: query }).first()
  await expect(record).toBeVisible()
  return record
}

async function deleteVisibleRoute(page: Page, routeName: string) {
  const record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
  if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
  page.once('dialog', (dialog) => dialog.accept())
  await record.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
}

async function cleanupTestPeople(page: Page) {
  await page.getByRole('link', { name: '数据管理' }).click()
  await page.getByRole('button', { name: /^使用者\s*\d+$/ }).click()
  for (const name of testPersonNames) {
    const row = page.locator('.record-row').filter({ hasText: name }).first()
    if (!(await row.isVisible().catch(() => false))) continue
    page.once('dialog', (dialog) => dialog.accept())
    await row.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.record-row').filter({ hasText: name })).toHaveCount(0)
  }
  await page.getByRole('link', { name: '线路总览' }).click()
}

test.describe.serial('v1.2.x task 4 dual route creation', () => {
  test.setTimeout(120_000)

  test.afterEach(async ({ page }) => {
    await authenticate(page)
    await page.evaluate(async ({ routeNames, personNames }) => {
      const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
      const headers = { 'X-CSRF-Token': auth.csrf_token }
      const routes = await fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json())
      for (const route of routes.filter((item: { name: string }) => routeNames.includes(item.name))) {
        const response = await fetch(`/api/business-routes/${route.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
        if (!response.ok && response.status !== 404) throw new Error(`dual-create route cleanup failed: ${response.status}`)
      }
      const people = await fetch('/api/persons', { credentials: 'same-origin' }).then((response) => response.json())
      for (const person of people.filter((item: { name: string }) => personNames.includes(item.name))) {
        const response = await fetch(`/api/persons/${person.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
        if (!response.ok && response.status !== 404) throw new Error(`dual-create person cleanup failed: ${response.status}`)
      }
    }, { routeNames: [formRouteName, graphRouteName], personNames: testPersonNames })
  })

  test('desktop creates equivalent route records with form and graph, then cross-edits them', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)
    await cleanupExistingRoutes(page)
    await createWithForm(page)
    await createWithGraph(page)

    let record = await searchAndOpen(page, formRouteName)
    await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '编辑', exact: true }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await editor.getByLabel('线路备注').fill('E2E_TEST 表单线路经表单编辑')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(editor).toBeHidden()
    await expect(record).toContainText('E2E_TEST 表单线路经表单编辑')

    await page.getByRole('button', { name: '返回全部线路' }).click()
    record = await searchAndOpen(page, graphRouteName)
    await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: new RegExp(graphRouteName) })
    const graphInspector = dialog.locator('.route-graph-inspector')
    const notesRow = graphInspector.locator('dt', { hasText: '备注' }).locator('..')
    await notesRow.getByRole('button').click()
    await graphInspector.getByLabel('备注', { exact: true }).fill('E2E_TEST 图创建线路经图编辑')
    await notesRow.getByRole('button', { name: '保存' }).click()
    await expect(graphInspector).toContainText('E2E_TEST 图创建线路经图编辑')
    await dialog.getByRole('button', { name: '关闭关系图' }).click()

    await page.reload()
    await expect(page.locator('.active-query')).toContainText(graphRouteName)
    record = page.locator('.business-route-record').filter({ hasText: graphRouteName }).first()
    await expect(record.locator('.route-expanded')).toHaveCount(0)
    await record.locator('.route-summary-row').click()
    await expect(record.locator('.ordered-route-path')).toContainText('示例入口B')
    await expect(record.locator('.ordered-route-path')).toContainText('E2E_TEST 香港出口B')
    await expect(record.locator('.route-split-summary')).toContainText('E2E_TEST 香港出口B')
    await record.getByRole('button', { name: '关系图', exact: true }).click()
    dialog = page.getByRole('dialog', { name: new RegExp(graphRouteName) })
    await expect(dialog.locator('.route-graph-inspector')).toContainText('E2E_TEST 图创建线路经图编辑')
    await dialog.getByRole('button', { name: '关闭关系图' }).click()
    await page.screenshot({ path: `${evidenceDir}/task4-desktop-consistent-route.png`, fullPage: true })

    await deleteVisibleRoute(page, graphRouteName)
    await page.getByRole('button', { name: '返回全部线路' }).click()
    record = await searchAndOpen(page, formRouteName)
    await deleteVisibleRoute(page, formRouteName)
    await cleanupTestPeople(page)
  })

  test('mobile exposes both modes and supports touch graph creation controls', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only')
    await authenticate(page)
    await page.getByRole('button', { name: '新建线路' }).first().tap()
    const chooser = page.getByRole('dialog', { name: '选择新建线路方式' })
    await expect(chooser.getByRole('button', { name: /表单创建/ })).toBeVisible()
    await expect(chooser.getByRole('button', { name: /关系图创建/ })).toBeVisible()
    await chooser.getByRole('button', { name: /关系图创建/ }).tap()
    const dialog = page.getByRole('dialog', { name: '关系图创建线路' })
    await dialog.locator('.graph-create-toolbar').getByRole('button', { name: '前置', exact: true }).tap()
    await dialog.locator('.graph-create-inspector').getByLabel('名称 *', { exact: true }).fill('E2E_TEST 手机触摸前置')
    await dialog.locator('.graph-create-toolbar').getByRole('button', { name: '落地', exact: true }).tap()
    await dialog.locator('.graph-create-inspector').getByLabel('名称 *', { exact: true }).fill('E2E_TEST 手机触摸落地')
    await dialog.getByRole('button', { name: '自动布局' }).tap()
    await dialog.getByRole('button', { name: '适配全部节点' }).tap()
    await page.screenshot({ path: `${evidenceDir}/task4-mobile-graph-create.png`, fullPage: false })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    await dialog.getByRole('button', { name: '关闭' }).tap()
  })
})
