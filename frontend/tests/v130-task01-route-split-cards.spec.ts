import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task01'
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

async function openCreator(page: Page) {
  await page.getByRole('button', { name: '新建线路' }).first().click()
  await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
  return page.getByRole('dialog', { name: '表单创建线路' })
}

async function addStep(editor: Locator, role: 'ix' | 'landing', label: string, address: string) {
  await editor.locator('.add-step-control select').selectOption(role)
  await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
  const step = editor.locator('.route-step-editor .step-editor-card').last()
  await step.getByLabel('名称 *').fill(label)
  await step.getByLabel('IP / 地址').fill(address)
  return step
}

async function saveEditor(editor: Locator, creating = false) {
  if (creating) {
    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()
  } else {
    await editor.getByRole('button', { name: '保存线路' }).click()
  }
}

async function openRecord(page: Page, routeName: string) {
  const record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
  await expect(record).toBeVisible()
  if ((await record.locator('.route-expanded').count()) === 0) await record.locator('.route-summary-row').click()
  await expect(record.locator('.route-expanded')).toBeVisible()
  return record
}

async function expectNoPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }))
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport)
}

test.describe('v1.3.0 task 01 complete route split cards', () => {
  test('renders no, single and branched outputs while preserving editor CRUD', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)

    const routeName = `E2E_TEST v130 route cards ${testInfo.project.name}`
    let editor = await openCreator(page)
    await editor.getByLabel('线路名称 *').fill(routeName)
    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST 广州入口')
    await entry.getByLabel('IP / 地址').fill('192.0.2.130')
    await addStep(editor, 'ix', 'E2E_TEST 前海 IX', '192.0.2.131')
    await addStep(editor, 'landing', 'E2E_TEST 示例落地', '198.51.100.130')
    await expect(editor.locator('.complete-route-editor .route-step-editor + .split-config-editor')).toBeVisible()
    await saveEditor(editor, true)

    let record = await openRecord(page, routeName)
    await expect(record.locator('.ordered-route-path > .route-step')).toHaveCount(3)
    await expect(record.locator('.route-output-stage')).toHaveCount(0)
    await expectNoPageOverflow(page)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-no-output.png`, fullPage: true })

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    let split = editor.locator('.split-config-editor')
    await split.getByLabel('分流模式').selectOption('ai')
    let output = split.locator('.split-output-card').first()
    await output.getByLabel('出口名称 *').fill('E2E_TEST 美国出口')
    await output.getByLabel('IP / 地址').fill('203.0.113.130')
    await output.getByLabel('域名').fill('us-exit.example.invalid')
    await output.getByRole('spinbutton', { name: '端口' }).fill('8443')
    await output.getByLabel('协议 / 转发类型').fill('SOCKS5')
    await output.getByLabel('传输方式').selectOption('TCP')
    await output.getByLabel('来源面板').fill('E2E_TEST Panel')
    await output.getByLabel('别名').fill('E2E_TEST Alias')
    await output.getByLabel('出口备注').fill('E2E_TEST 单出口备注')
    await saveEditor(editor)

    record = await openRecord(page, routeName)
    await expect(record.locator('.route-output-stage.single-output')).toHaveCount(1)
    await expect(record.locator('.ordered-route-path .route-step')).toHaveCount(4)
    await expect(record.locator('.route-output-card')).toContainText('203.0.113.130')
    await expect(record.locator('.route-output-card')).toContainText('us-exit.example.invalid')
    await expect(record.locator('.route-output-card')).toContainText('8443')
    await expect(record.locator('.route-output-card')).toContainText('SOCKS5')
    await expect(record.locator('.route-output-card')).toContainText('TCP')
    await expect(record.locator('.route-output-card')).toContainText('E2E_TEST 单出口备注')
    const singleCards = record.locator('.ordered-route-path .route-step')
    const landingBox = await singleCards.nth(2).boundingBox()
    const outputBox = await singleCards.nth(3).boundingBox()
    expect(landingBox).not.toBeNull()
    expect(outputBox).not.toBeNull()
    if (testInfo.project.name === 'desktop-chromium') expect(outputBox!.x).toBeGreaterThan(landingBox!.x)
    else expect(outputBox!.y).toBeGreaterThan(landingBox!.y)
    await expectNoPageOverflow(page)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-single-ai-output.png`, fullPage: true })

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    output = split.locator('.split-output-card').first()
    await output.getByLabel('出口名称 *').fill('E2E_TEST 美国出口已修改')
    await split.getByRole('button', { name: '添加其他出口' }).click()
    const second = split.locator('.split-output-card').nth(1)
    await second.getByLabel('出口名称 *').fill('E2E_TEST 香港出口')
    await second.getByLabel('IP / 地址').fill('203.0.113.131')
    await saveEditor(editor)

    record = await openRecord(page, routeName)
    await expect(record.locator('.route-output-stage.multiple-outputs')).toContainText('2 个并行出口')
    await expect(record.locator('.route-output-card')).toHaveCount(2)
    await expect(record.locator('.route-output-card').first()).toContainText('已修改')
    await expect(record.locator('.route-output-card').nth(1)).toContainText('香港出口')
    await expectNoPageOverflow(page)
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-multiple-ai-outputs.png`, fullPage: true })

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await split.getByLabel('分流模式').selectOption('full_proxy')
    await saveEditor(editor)
    record = await openRecord(page, routeName)
    await expect(record.locator('.route-output-stage.multiple-outputs')).toContainText('全流量分流')
    await expect(record.locator('.route-output-card')).toHaveCount(2)

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await split.locator('.split-output-card').nth(1).getByRole('button', { name: '删除分流出口' }).click()
    await saveEditor(editor)
    record = await openRecord(page, routeName)
    await expect(record.locator('.route-output-stage.single-output')).toHaveCount(1)
    await expect(record.locator('.route-output-card')).toHaveCount(1)
    await expect(record.locator('.route-output-card')).toContainText('全流量分流')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-single-full-output.png`, fullPage: true })

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await split.locator('.split-output-card').first().getByRole('button', { name: '删除分流出口' }).click()
    await saveEditor(editor)
    record = await openRecord(page, routeName)
    await expect(record.locator('.ordered-route-path > .route-step')).toHaveCount(3)
    await expect(record.locator('.route-output-stage')).toHaveCount(0)

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await expect(split.locator('.split-output-card')).toHaveCount(1)
    await expect(split.locator('.split-output-card').getByLabel('出口名称 *')).toHaveValue('')
    await editor.getByRole('button', { name: '取消' }).click()

    expect(consoleErrors).toEqual([])
    await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n') || 'No console errors', contentType: 'text/plain' })
    record = await openRecord(page, routeName)
    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
  })
})
