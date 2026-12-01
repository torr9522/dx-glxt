import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v130-task02'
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

async function openAccounting(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
  else {
    const link = page.locator('.sidebar').getByRole('link', { name: '资源总览' })
    if (!await link.isVisible()) await page.locator('.sidebar').getByRole('button', { name: '记账系统' }).click()
    await link.click()
  }
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function openRoutes(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '线路' }).tap()
  else await page.locator('.sidebar').getByRole('link', { name: '线路总览' }).click()
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

test.describe('v1.3.0 task 02 temporary expansion state', () => {
  test('resets route, resource and merchant-group expansion without clearing view/search state', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const consoleErrors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await authenticate(page)

    const routes = page.locator('.business-route-record')
    await expect(routes.first().locator('.route-expanded')).toHaveCount(0)
    await routes.first().locator('.route-summary-row').click()
    await expect(routes.first().locator('.route-expanded')).toBeVisible()
    await expect(page).not.toHaveURL(/[?&]route=/)
    await page.reload()
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)

    const routeSearch = page.getByRole('searchbox', { name: '搜索业务线路' })
    await routeSearch.fill('示例')
    await page.getByRole('search').getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.active-query')).toContainText('示例')
    await page.locator('.business-route-record').first().locator('.route-summary-row').click()
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.active-query')).toContainText('示例')
    await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue('示例')
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)

    await page.locator('.business-route-record').first().locator('.route-summary-row').click()
    await openAccounting(page, mobile)
    await page.goBack()
    await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
    await expect(page.locator('.active-query')).toContainText('示例')
    await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)
    await page.goForward()
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()

    if (!await page.getByText('还没有服务器资源').isVisible().catch(() => false)) {
      const stale = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST v130 state resource' }).first()
      if (await stale.isVisible().catch(() => false)) {
        if (!(await stale.getAttribute('class'))?.includes('expanded')) await stale.locator('.accounting-resource-summary').click()
        page.once('dialog', (dialog) => dialog.accept())
        await stale.getByRole('button', { name: '删除' }).click()
      }
    }
    await page.getByRole('button', { name: '新增资源' }).first().click()
    const editor = page.getByRole('dialog', { name: '新增服务器资源' })
    await editor.getByLabel('资源名称 *').fill('E2E_TEST v130 state resource')
    await editor.getByLabel('商家').fill('E2E_TEST v130 state merchant')
    await editor.getByRole('button', { name: '新增资源' }).click()
    let resource = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST v130 state resource' }).first()
    await resource.locator('.accounting-resource-summary').click()
    await expect(resource.locator('.accounting-resource-detail')).toBeVisible()
    await page.reload()
    await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)

    const accountingSearch = page.getByRole('searchbox', { name: '搜索服务器资源' })
    await accountingSearch.fill('v130 state')
    await page.locator('.accounting-search').getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.active-query')).toContainText('v130 state')
    resource = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST v130 state resource' }).first()
    await resource.locator('.accounting-resource-summary').click()
    await openRoutes(page, mobile)
    await page.goBack()
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    await expect(page.getByRole('searchbox', { name: '搜索服务器资源' })).toHaveValue('v130 state')
    await expect(page.locator('.active-query')).toContainText('v130 state')
    await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)
    await page.goForward()
    await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
    await page.goBack()

    await page.getByRole('button', { name: '按商家' }).click()
    await expect(page.locator('.accounting-merchant-groups > section')).toHaveCount(1)
    const group = page.locator('.accounting-merchant-groups > section').first()
    await expect(group.locator(':scope > button')).toHaveAttribute('aria-expanded', 'false')
    await group.locator(':scope > button').click()
    await expect(group.locator(':scope > button')).toHaveAttribute('aria-expanded', 'true')
    await openRoutes(page, mobile)
    await page.goBack()
    await expect(page.getByRole('button', { name: '按商家' })).toHaveClass(/active/)
    await expect(page.locator('.accounting-merchant-groups > section').first().locator(':scope > button')).toHaveAttribute('aria-expanded', 'false')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-collapsed-return-state.png`, fullPage: true })

    await page.getByRole('button', { name: '按服务器' }).click()
    resource = page.locator('.accounting-resource-record').filter({ hasText: 'E2E_TEST v130 state resource' }).first()
    await resource.locator('.accounting-resource-summary').click()
    page.once('dialog', (dialog) => dialog.accept())
    await resource.getByRole('button', { name: '删除' }).click()
    await page.getByRole('button', { name: '商家管理' }).click()
    const manager = page.getByRole('dialog', { name: '商家管理' })
    page.once('dialog', (dialog) => dialog.accept())
    await manager.getByRole('button', { name: '删除商家 E2E_TEST v130 state merchant' }).click()
    await manager.getByRole('button', { name: '关闭商家管理' }).click()
    expect(consoleErrors).toEqual([])
  })
})
