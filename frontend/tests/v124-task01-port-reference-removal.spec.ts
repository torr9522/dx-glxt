import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v124-task01'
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

test.describe('v1.2.4 task 01 direct route node entry', () => {
  test('creates and edits a three-node route without global endpoint references', async ({ page }, testInfo) => {
    await authenticate(page)
    const routeName = `E2E_TEST V124 TASK01 ${testInfo.project.name}`
    const leftovers = page.locator('.business-route-record').filter({ hasText: 'E2E_TEST V124 TASK01' })
    while (await leftovers.count()) {
      const record = leftovers.first()
      if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await record.getByRole('button', { name: '删除' }).click()
    }
    await page.getByRole('button', { name: '新建线路' }).first().click()
    await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
    let editor = page.getByRole('dialog', { name: '表单创建线路' })
    await expect(editor.getByText('引用已有端口（可选）')).toHaveCount(0)
    await editor.getByLabel('线路名称 *').fill(routeName)

    const entry = editor.locator('.route-step-editor .step-editor-card').first()
    await entry.getByLabel('名称 *').fill('E2E_TEST 广州入口')
    await entry.getByLabel('IP / 地址').fill('192.0.2.124')
    await entry.getByRole('spinbutton', { name: '端口' }).fill('21240')

    await editor.locator('.add-step-control select').selectOption('ix')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const ix = editor.locator('.route-step-editor .step-editor-card').nth(1)
    await ix.getByLabel('名称 *').fill('E2E_TEST 示例交换点 A')
    await ix.getByLabel('IP / 地址').fill('198.51.100.124')
    await ix.getByRole('spinbutton', { name: '端口' }).fill('31240')

    await editor.locator('.add-step-control select').selectOption('landing')
    await editor.locator('.add-step-control').getByRole('button', { name: '添加节点' }).click()
    const landing = editor.locator('.route-step-editor .step-editor-card').nth(2)
    await landing.getByLabel('名称 *').fill('E2E_TEST 示例落地 E')
    await landing.getByLabel('IP / 地址').fill('203.0.113.124')
    await landing.getByRole('spinbutton', { name: '端口' }).fill('41240')

    await editor.getByRole('button', { name: '预览线路' }).click()
    await editor.getByRole('button', { name: '确认创建线路' }).click()
    const record = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    await expect(record).toBeVisible()
    if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
    await expect(record.locator('.ordered-route-path .route-step')).toHaveCount(3)

    await record.getByRole('button', { name: '编辑', exact: true }).click()
    editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(editor.getByText('引用已有端口（可选）')).toHaveCount(0)
    const reopenedLanding = editor.locator('.route-step-editor .step-editor-card').nth(2)
    await expect(reopenedLanding.getByLabel('IP / 地址')).toHaveValue('203.0.113.124')
    await expect(reopenedLanding.getByRole('spinbutton', { name: '端口' })).toHaveValue('41240')
    await reopenedLanding.getByLabel('IP / 地址').fill('203.0.113.125')
    await reopenedLanding.getByRole('spinbutton', { name: '端口' }).fill('41241')
    await editor.getByRole('button', { name: '保存线路' }).click()

    await page.reload()
    await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
    const persisted = page.locator('.business-route-record').filter({ hasText: routeName }).first()
    if (!(await persisted.getAttribute('class'))?.includes('expanded')) await persisted.locator('.route-summary-row').click()
    await expect(persisted).toContainText('203.0.113.125')
    await expect(persisted).toContainText('41241')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-direct-node-entry.png`, fullPage: true })

    page.once('dialog', (dialog) => dialog.accept())
    await persisted.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: routeName })).toHaveCount(0)
  })
})
