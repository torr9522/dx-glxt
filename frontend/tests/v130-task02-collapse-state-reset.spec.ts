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
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function createRoute(page: Page, name: string): Promise<string> {
  return page.evaluate(async (routeName) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const response = await fetch('/api/business-routes', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token },
      body: JSON.stringify({
        name: routeName,
        status: 'active',
        expires_on: null,
        tags: ['E2E_TEST'],
        source: 'isolated Task 02 fixture',
        split_mode: null,
        notes: 'Created and removed by v130-task02-collapse-state-reset.spec.ts',
        extra: {},
        person_ids: [],
        new_person_names: [],
        steps: [{
          role: 'entry',
          label: `${routeName} entry`,
          address: '192.0.2.202',
          domain: 'task02.example.test',
          port: 2202,
          protocol_type: 'E2E fixture',
          transport: 'tcp',
          panel_name: '',
          aliases: '',
          notes: '',
        }],
        split_outputs: [],
      }),
    })
    if (!response.ok) throw new Error(`route fixture creation failed: ${response.status}`)
    return (await response.json()).id
  }, name)
}

async function cleanupFixtures(page: Page, routeId: string | null, resourceName: string, merchantName: string) {
  await page.evaluate(async ({ targetRouteId, targetResourceName, targetMerchantName }) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name === targetResourceName)) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers,
      })
      if (!response.ok && response.status !== 404) throw new Error(`resource cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name === targetMerchantName)) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers,
      })
      if (!response.ok && response.status !== 404) throw new Error(`merchant cleanup failed: ${response.status}`)
    }
    if (targetRouteId) {
      const response = await fetch(`/api/business-routes/${targetRouteId}`, {
        method: 'DELETE', credentials: 'same-origin', headers,
      })
      if (!response.ok && response.status !== 404) throw new Error(`route cleanup failed: ${response.status}`)
    }
  }, { targetRouteId: routeId, targetResourceName: resourceName, targetMerchantName: merchantName })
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
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(16).slice(2)}`
    const routeName = `E2E_TEST_${suffix}_route`
    const resourceName = `E2E_TEST_${suffix}_resource`
    const merchantName = `E2E_TEST_${suffix}_merchant`
    let routeId: string | null = null

    try {
      routeId = await createRoute(page, routeName)
      await page.reload()
      const route = page.locator('.business-route-record').filter({ hasText: routeName })
      await expect(route.locator('.route-expanded')).toHaveCount(0)
      await route.locator('.route-summary-row').click()
      await expect(route.locator('.route-expanded')).toBeVisible()
      await expect(page).not.toHaveURL(/[?&]route=/)
      await page.reload()
      await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)

      const routeSearch = page.getByRole('searchbox', { name: '搜索业务线路' })
      await routeSearch.fill(routeName)
      await page.getByRole('search').getByRole('button', { name: '搜索', exact: true }).click()
      await expect(page.locator('.active-query')).toContainText(routeName)
      await page.locator('.business-route-record').filter({ hasText: routeName }).locator('.route-summary-row').click()
      await expect(page.locator('.business-route-record.expanded')).toHaveCount(1)
      await page.reload()
      await expect(page.locator('.active-query')).toContainText(routeName)
      await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue(routeName)
      await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)

      await page.locator('.business-route-record').filter({ hasText: routeName }).locator('.route-summary-row').click()
      await openAccounting(page, mobile)
      await page.goBack()
      await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
      await expect(page.locator('.active-query')).toContainText(routeName)
      await expect(page.locator('.business-route-record.expanded')).toHaveCount(0)
      await page.goForward()
      await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()

      await page.getByRole('button', { name: '新增资源' }).first().click()
      const editor = page.getByRole('dialog', { name: '新增服务器资源' })
      await editor.getByLabel('资源名称 *').fill(resourceName)
      await editor.getByLabel('商家', { exact: true }).fill(merchantName)
      await editor.locator('.merchant-create-option').click()
      await editor.getByRole('button', { name: '新增资源' }).click()
      let resource = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
      await resource.locator('.accounting-resource-summary').click()
      await expect(resource.locator('.accounting-resource-detail')).toBeVisible()
      await page.reload()
      await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)

      const accountingSearch = page.getByRole('searchbox', { name: '搜索服务器资源' })
      await accountingSearch.fill(resourceName)
      await page.locator('.accounting-search').getByRole('button', { name: '搜索', exact: true }).click()
      await expect(page.locator('.active-query')).toContainText(resourceName)
      resource = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
      await resource.locator('.accounting-resource-summary').click()
      await openRoutes(page, mobile)
      await page.goBack()
      await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
      await expect(page.getByRole('searchbox', { name: '搜索服务器资源' })).toHaveValue(resourceName)
      await expect(page.locator('.active-query')).toContainText(resourceName)
      await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)
      await page.goForward()
      await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
      await page.goBack()

      await page.getByRole('button', { name: '按商家' }).click()
      const group = page.locator('.accounting-merchant-groups > section').filter({ hasText: merchantName })
      await expect(group.locator(':scope > button')).toHaveAttribute('aria-expanded', 'false')
      await group.locator(':scope > button').click()
      await expect(group.locator(':scope > button')).toHaveAttribute('aria-expanded', 'true')
      await openRoutes(page, mobile)
      await page.goBack()
      await expect(page.getByRole('button', { name: '按商家' })).toHaveClass(/active/)
      await expect(page.locator('.accounting-merchant-groups > section').filter({ hasText: merchantName }).locator(':scope > button')).toHaveAttribute('aria-expanded', 'false')
      await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-collapsed-return-state.png`, fullPage: true })

      await page.getByRole('button', { name: '按服务器' }).click()
      resource = page.locator('.accounting-resource-record').filter({ hasText: resourceName }).first()
      await resource.locator('.accounting-resource-summary').click()
      page.once('dialog', (dialog) => dialog.accept())
      await resource.getByRole('button', { name: '删除' }).click()
      expect(consoleErrors).toEqual([])
    } finally {
      await cleanupFixtures(page, routeId, resourceName, merchantName)
      await expect.poll(async () => page.evaluate(async (prefix) => {
        const [routes, resources, merchants] = await Promise.all([
          fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json()),
          fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json()),
          fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json()),
        ])
        return [...routes, ...resources, ...merchants].filter((item: { name: string }) => item.name?.startsWith(prefix)).length
      }, `E2E_TEST_${suffix}`)).toBe(0)
    }
  })
})
