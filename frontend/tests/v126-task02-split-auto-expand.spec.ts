import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v126-task02'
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

async function openFormCreator(page: Page) {
  await page.getByRole('button', { name: '新建线路' }).first().click()
  await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
  return page.getByRole('dialog', { name: '表单创建线路' })
}

async function addStep(editor: Locator, role: 'landing' | 'ix', label: string) {
  await editor.locator('.add-step-control select').selectOption(role)
  await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
  const step = editor.locator('.route-step-editor .step-editor-card').last()
  await step.getByLabel('名称 *').fill(label)
  return step
}

test.describe('v1.2.6 task 02 split output auto expansion', () => {
  test('creates only meaningful outputs while preserving multi-output drafts and mode changes', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await authenticate(page)

    let editor = await openFormCreator(page)
    let split = editor.locator('.split-config-editor')
    await expect(split.getByRole('button', { name: '添加其他出口' })).toBeDisabled()
    await split.getByLabel('分流模式').selectOption('full_proxy')
    await expect(split.locator('.split-output-card')).toHaveCount(1)
    await expect(split).toContainText('当前基础链路没有落地节点')
    await editor.getByRole('button', { name: '取消' }).click()
    const chooseDialog = page.getByRole('dialog', { name: '选择新建线路方式' })
    await expect(chooseDialog).toBeVisible()
    await chooseDialog.getByRole('button', { name: '关闭' }).click()
    await expect(chooseDialog).toHaveCount(0)

    const routeName = `E2E_TEST v126 split ${testInfo.project.name}`
    editor = await openFormCreator(page)
    await editor.getByLabel('线路名称 *').fill(routeName)
    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST 入口')
    const landing = await addStep(editor, 'landing', 'E2E_TEST 唯一落地')
    await landing.getByLabel('IP / 地址').fill('198.51.100.126')
    split = editor.locator('.split-config-editor')
    await split.getByLabel('分流模式').selectOption('ai')
    await expect(split.locator('.split-output-card')).toHaveCount(1)
    await expect(split.getByRole('button', { name: '添加其他出口' })).toBeEnabled()
    const first = split.locator('.split-output-card').first()
    await expect(first.getByLabel('归属落地入口')).toHaveValue('1')
    await first.getByLabel('出口名称 *').fill('E2E_TEST AI 出口一')
    await first.getByLabel('IP / 地址').fill('203.0.113.126')
    await first.getByRole('spinbutton', { name: '端口' }).fill('8443')
    await first.getByLabel('协议 / 转发类型').fill('SOCKS5')
    await split.getByRole('button', { name: '添加其他出口' }).click()
    await expect(split.locator('.split-output-card')).toHaveCount(2)
    const second = split.locator('.split-output-card').nth(1)
    await expect(second.getByLabel('归属落地入口')).toHaveValue('1')
    await second.getByLabel('出口名称 *').fill('E2E_TEST AI 出口二')
    await second.getByLabel('IP / 地址').fill('203.0.113.127')
    await split.getByLabel('分流模式').selectOption('full_proxy')
    await expect(split.locator('.split-output-card')).toHaveCount(2)
    await expect(first.getByLabel('出口名称 *')).toHaveValue('E2E_TEST AI 出口一')
    await expect(second.getByLabel('出口名称 *')).toHaveValue('E2E_TEST AI 出口二')
    await split.getByLabel('分流模式').selectOption('ai')
    await editor.getByRole('button', { name: '添加字段' }).click()
    await editor.locator('.extra-editor input').nth(0).fill('ai分流')
    await editor.locator('.extra-editor input').nth(1).fill('1.1.1.1')
    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()

    let record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.locator('.route-split-summary article')).toHaveCount(2)
    await expect(record).toContainText('ai分流')
    await expect(record).toContainText('1.1.1.1')
    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await expect(split.locator('.split-output-card')).toHaveCount(2)
    await split.getByRole('button', { name: '添加其他出口' }).click()
    await expect(split.locator('.split-output-card')).toHaveCount(3)
    await editor.getByRole('button', { name: '取消' }).click()

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await expect(split.locator('.split-output-card')).toHaveCount(2)
    await split.locator('.split-output-card').first().getByRole('button', { name: '删除分流出口' }).click()
    await split.locator('.split-output-card').first().getByRole('button', { name: '删除分流出口' }).click()
    await expect(split.locator('.split-output-card')).toHaveCount(0)
    await editor.getByRole('button', { name: '保存线路' }).click()

    record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await expect(split.locator('.split-output-card')).toHaveCount(1)
    await expect(split.locator('.split-output-card').getByLabel('出口名称 *')).toHaveValue('')
    await editor.getByRole('button', { name: '保存线路' }).click()

    const routeId = await record.getAttribute('data-route-id')
    const saved = await page.evaluate(async (id) => {
      const response = await fetch('/api/business-routes')
      const routes = await response.json()
      return routes.find((route: { id: string }) => route.id === id)
    }, routeId)
    expect(saved.split_mode).toBe('ai')
    expect(saved.split_outputs).toEqual([])

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    split = editor.locator('.split-config-editor')
    await split.locator('.split-output-card').getByLabel('IP / 地址').fill('203.0.113.200')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(editor.getByText('每个分流出口都需要名称或资产引用')).toBeVisible()
    await editor.getByRole('button', { name: '取消' }).click()

    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-split-auto-expand.png`, fullPage: true })
    expect(consoleErrors).toEqual([])
    await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n') || 'No console errors', contentType: 'text/plain' })

    record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    page.once('dialog', (dialog) => dialog.accept())
    await record.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
  })
})
