import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v126-task03'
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

function dateOffset(days: number) {
  const value = new Date()
  value.setHours(12, 0, 0, 0)
  value.setDate(value.getDate() + days)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

async function openAccounting(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
  else await page.locator('.sidebar').getByRole('link', { name: '资源总览' }).click()
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function createResource(page: Page, values: { name: string; merchant?: string; expiry?: string; account?: string; password?: string; address?: string }) {
  await page.getByRole('button', { name: '新增资源' }).first().click()
  const dialog = page.getByRole('dialog', { name: '新增服务器资源' })
  await dialog.getByLabel('资源名称 *').fill(values.name)
  if (values.merchant) await dialog.getByLabel('商家').fill(values.merchant)
  if (values.address) await dialog.getByLabel('IP / 地址').fill(values.address)
  if (values.expiry) await dialog.getByLabel('到期日期', { exact: true }).fill(values.expiry)
  if (values.account) await dialog.getByLabel('账号').fill(values.account)
  if (values.password) await dialog.locator('input[type="password"]').fill(values.password)
  await dialog.getByRole('button', { name: '新增资源' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.accounting-resource-record').filter({ hasText: values.name })).toBeVisible()
}

async function search(page: Page, value: string) {
  const input = page.getByRole('searchbox', { name: '搜索服务器资源' })
  await input.fill(value)
  await page.locator('.accounting-search').getByRole('button', { name: '搜索', exact: true }).click()
}

test.describe('v1.2.6 task 03 independent accounting system', () => {
  test('uses grouped navigation, independent resource views, encrypted credentials, reminders and backups', async ({ page }, testInfo) => {
    test.setTimeout(240_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)

    if (!mobile) {
      const lineGroup = page.locator('.sidebar').getByRole('button', { name: '线路系统' })
      await expect(lineGroup).toHaveAttribute('aria-expanded', 'true')
      await lineGroup.click()
      await expect(lineGroup).toHaveAttribute('aria-expanded', 'false')
      await lineGroup.click()
      await page.locator('.sidebar').getByRole('link', { name: '数据管理' }).click()
      await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
      const accountingGroup = page.locator('.sidebar').getByRole('button', { name: '记账系统' })
      await accountingGroup.click()
    } else {
      await page.locator('.mobile-nav').getByRole('link', { name: '数据' }).tap()
      await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    }
    await openAccounting(page, mobile)
    await expect(page.getByText('还没有服务器资源')).toBeVisible()
    await expect(page.locator('.accounting-stats article').nth(0)).toContainText('0')

    await page.getByRole('button', { name: '商家管理' }).click()
    const merchantDialog = page.getByRole('dialog', { name: '商家管理' })
    await merchantDialog.getByLabel('新增商家').fill('ExampleCloud')
    await merchantDialog.getByRole('button', { name: '新增商家' }).click()
    await expect(merchantDialog.getByText('ExampleCloud')).toBeVisible()
    await merchantDialog.getByLabel('新增商家').fill('SampleCloud')
    await merchantDialog.getByRole('button', { name: '新增商家' }).click()
    await expect(merchantDialog.getByText('SampleCloud')).toBeVisible()
    await merchantDialog.getByLabel('新增商家').fill('examplecloud')
    await merchantDialog.getByRole('button', { name: '新增商家' }).click()
    await expect(merchantDialog.getByText('该商家已存在')).toBeVisible()
    expect(consoleErrors.every((message) => message.includes('409'))).toBe(true)
    consoleErrors.length = 0
    await merchantDialog.getByRole('button', { name: '关闭商家管理' }).click()

    await createResource(page, { name: 'E2E_TEST 示例资源 A', merchant: 'ExampleCloud', expiry: dateOffset(0), account: 'hk-account@example.test', password: 'E2E-secret-Resource-126', address: '203.0.113.61' })
    await createResource(page, { name: 'E2E_TEST 示例资源 B', merchant: 'ExampleCloud', expiry: dateOffset(7), address: '203.0.113.62' })
    await createResource(page, { name: 'E2E_TEST 示例资源 C', merchant: 'SampleCloud', expiry: dateOffset(8), address: '203.0.113.63' })
    await createResource(page, { name: 'E2E_TEST 明天到期', expiry: dateOffset(1) })
    await createResource(page, { name: 'E2E_TEST 已过期', expiry: dateOffset(-1) })
    await createResource(page, { name: 'E2E_TEST 未记录到期' })
    await expect(page.locator('.accounting-resource-record')).toHaveCount(6)
    await expect(page.locator('.accounting-stats article').nth(0)).toContainText('6')
    await expect(page.locator('.accounting-stats article').nth(1)).toContainText('3')
    await expect(page.locator('.accounting-stats article').nth(2)).toContainText('1')
    await expect(page.locator('.accounting-alerts > button')).toHaveCount(4)

    await page.getByRole('button', { name: '按商家' }).click()
    const groups = page.locator('.accounting-merchant-groups > section')
    await expect(groups).toHaveCount(3)
    await expect(groups.filter({ hasText: 'ExampleCloud' }).first()).toContainText('2 条资源')
    await expect(groups.filter({ hasText: 'SampleCloud' }).first()).toContainText('1 条资源')
    await expect(groups.filter({ hasText: '未指定商家' }).first()).toContainText('3 条资源')
    await expect(groups.filter({ hasText: 'ExampleCloud' }).first().getByText('E2E_TEST 示例资源 A')).toHaveCount(0)
    await groups.filter({ hasText: 'ExampleCloud' }).first().locator(':scope > button').click()
    await expect(groups.filter({ hasText: 'ExampleCloud' }).first().getByText('E2E_TEST 示例资源 A')).toBeVisible()
    await page.getByRole('button', { name: '按服务器' }).click()

    let hk = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST 示例资源 A' }).first()
    await hk.locator('.accounting-resource-summary').click()
    await expect(hk.getByText('hk-account@example.test')).toBeVisible()
    await hk.getByRole('button', { name: '查看密码' }).click()
    await expect(hk.getByText('E2E-secret-Resource-126')).toBeVisible()
    await hk.getByRole('button', { name: '隐藏密码' }).click()
    await hk.getByRole('button', { name: '编辑' }).click()
    let editor = page.getByRole('dialog', { name: /编辑资源/ })
    await editor.getByLabel('资源名称 *').fill('E2E_TEST 示例资源 A 修改')
    await editor.getByRole('button', { name: '保存修改' }).click()
    await expect(page.getByText('E2E_TEST 示例资源 A 修改').first()).toBeVisible()
    await expect(page.getByText('E2E_TEST 示例资源 B').first()).toBeVisible()

    await search(page, 'hk-account@example.test')
    await expect(page.locator('.accounting-resource-record')).toHaveCount(1)
    await expect(page.locator('.accounting-resource-record')).toContainText('E2E_TEST 示例资源 A 修改')
    await search(page, 'E2E-secret-Resource-126')
    await expect(page.locator('.accounting-resource-record')).toHaveCount(0)
    await page.getByRole('button', { name: '返回全部资源' }).click()
    await expect(page.locator('.accounting-resource-record')).toHaveCount(6)

    if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '备份' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '备份恢复' }).click()
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    const backupRows = page.locator('.accounting-backup-list .backup-rows > div')
    const backupCount = await backupRows.count()
    await page.getByRole('button', { name: /创建记账数据库备份/ }).click()
    await expect(backupRows).toHaveCount(backupCount + 1)
    await openAccounting(page, mobile)
    hk = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST 示例资源 A 修改' }).first()
    await hk.locator('.accounting-resource-summary').click()
    await hk.getByRole('button', { name: '编辑' }).click()
    editor = page.getByRole('dialog', { name: /编辑资源/ })
    await editor.getByLabel('资源名称 *').fill('E2E_TEST 备份后修改')
    await editor.getByRole('button', { name: '保存修改' }).click()
    if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '备份' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '备份恢复' }).click()
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.accounting-backup-list .backup-rows > div').first().getByRole('button', { name: '恢复记账' }).click()
    await expect(page.getByText('记账数据库已恢复')).toBeVisible()
    await openAccounting(page, mobile)
    await expect(page.getByText('E2E_TEST 示例资源 A 修改').first()).toBeVisible()
    await expect(page.getByText('E2E_TEST 备份后修改')).toHaveCount(0)

    await page.getByRole('button', { name: '商家管理' }).click()
    const manager = page.getByRole('dialog', { name: '商家管理' })
    page.once('dialog', (dialog) => dialog.accept())
    await manager.getByRole('button', { name: '删除商家 ExampleCloud' }).click()
    await expect(manager.getByText('仍有关联资源')).toBeVisible()
    expect(consoleErrors.every((message) => message.includes('409'))).toBe(true)
    consoleErrors.length = 0
    const samplecloudRow = manager.locator('.merchant-manager-list > div').filter({ hasText: 'SampleCloud' })
    await samplecloudRow.getByRole('button', { name: '编辑' }).click()
    await manager.getByLabel('修改商家名称').fill('SampleCloud Cloud')
    await manager.getByRole('button', { name: '保存名称' }).click()
    await expect(manager.getByText('SampleCloud Cloud')).toBeVisible()
    await manager.getByRole('button', { name: '关闭商家管理' }).click()
    await expect(page.getByText('SampleCloud Cloud').first()).toBeVisible()

    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-accounting-system.png`, fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    expect(consoleErrors).toEqual([])
    await testInfo.attach('browser-console-errors', { body: consoleErrors.join('\n') || 'No console errors', contentType: 'text/plain' })

    for (const name of ['E2E_TEST 示例资源 A 修改', 'E2E_TEST 示例资源 B', 'E2E_TEST 示例资源 C', 'E2E_TEST 明天到期', 'E2E_TEST 已过期', 'E2E_TEST 未记录到期']) {
      const record = page.locator('.accounting-resource-record').filter({ hasText: name }).first()
      if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.accounting-resource-summary').click()
      page.once('dialog', (dialog) => dialog.accept())
      await record.getByRole('button', { name: '删除' }).click()
      await expect(page.locator('.accounting-resource-record').filter({ hasText: name })).toHaveCount(0)
    }
    await page.getByRole('button', { name: '商家管理' }).click()
    const cleanupManager = page.getByRole('dialog', { name: '商家管理' })
    for (const name of ['ExampleCloud', 'SampleCloud Cloud']) {
      page.once('dialog', (dialog) => dialog.accept())
      await cleanupManager.getByRole('button', { name: `删除商家 ${name}` }).click()
    }
    await cleanupManager.getByRole('button', { name: '关闭商家管理' }).click()
    await expect(page.getByText('还没有服务器资源')).toBeVisible()
  })
})
