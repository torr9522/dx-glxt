import { expect, test, type Page, type Route } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v122-task1-startup-lifecycle'
mkdirSync(evidenceDir, { recursive: true })

const username = 'e2e_admin'
const password = 'E2E-only-password-8472'

async function delay(milliseconds: number) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function delayedJson(route: Route, body: unknown, milliseconds = 1_000) {
  await delay(milliseconds)
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => undefined)
}

async function reachLogin(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '登录私人线路库' })).toBeVisible()
}

async function authenticate(page: Page) {
  await reachLogin(page)
  await page.getByLabel('用户名').fill(username)
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: '安全登录' }).click()
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
  await expect(page.locator('.business-route-record')).toHaveCount(6)
}

test.describe.serial('v1.2.2 task 1 bounded startup and route loading', () => {
  test.beforeEach(async ({ request }) => {
    const response = await request.get('/v122-test-build.json')
    const contentType = response.headers()['content-type'] || ''
    test.skip(!contentType.includes('application/json'), 'requires scripts/run-v122-browser-regression.sh short-timeout build')
    expect(response.ok()).toBe(true)
    expect(await response.json()).toEqual({
      suite: 'v122-startup-lifecycle',
      api_timeout_ms: 500,
      api_retry_delay_ms: 0,
    })
  })

  test('initialization timeout exits loading and manual retry recovers', async ({ page }) => {
    await page.route('**/api/auth/status', (route) => delayedJson(route, { setup_required: false, authenticated: false }))
    await page.goto('/')
    await expect(page.getByText('无法打开私人线路库')).toBeVisible({ timeout: 3_000 })
    await expect(page.getByText('请求超时，请检查网络或服务状态后重试')).toBeVisible()
    await expect(page.getByText('正在打开私人线路库…')).toHaveCount(0)
    await page.screenshot({ path: `${evidenceDir}/task1-initialization-timeout.png`, fullPage: true })

    await page.unroute('**/api/auth/status')
    await page.getByRole('button', { name: '重试' }).click()
    await expect(page.getByRole('heading', { name: '登录私人线路库' })).toBeVisible()
  })

  test('login 401 and timeout both restore the submit button', async ({ page }) => {
    await reachLogin(page)
    await page.route('**/api/auth/login', (route) => route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: '用户名或密码错误' }),
    }))
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill('Wrong-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
    await expect(page.getByText('用户名或密码错误')).toBeVisible()
    await expect(page.getByRole('button', { name: '安全登录' })).toBeEnabled()

    await page.unroute('**/api/auth/login')
    await page.route('**/api/auth/login', (route) => delayedJson(route, { authenticated: true, username, csrf_token: 'test', setup_required: false }))
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
    await expect(page.getByText('请求超时，请检查网络或服务状态后重试')).toBeVisible({ timeout: 2_000 })
    await expect(page.getByRole('button', { name: '安全登录' })).toBeEnabled()
    await page.screenshot({ path: `${evidenceDir}/task1-login-timeout.png`, fullPage: true })
  })

  test('route list retries one transient 500 and then loads', async ({ page }) => {
    let attempts = 0
    await page.route('**/api/business-routes', async (route) => {
      attempts += 1
      if (attempts === 1) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'isolated transient failure' }) })
      } else {
        await route.fallback()
      }
    })
    await authenticate(page)
    expect(attempts).toBe(2)
    await expect(page.locator('.route-count')).toHaveText('6 条线路')
  })

  test('route timeout and 500 never masquerade as an empty database', async ({ page }) => {
    await reachLogin(page)
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.route('**/api/business-routes', (route) => delayedJson(route, []))
    await page.getByRole('button', { name: '安全登录' }).click()
    await expect(page.getByText('线路列表读取失败')).toBeVisible({ timeout: 3_000 })
    await expect(page.locator('.route-count')).toHaveText('加载失败')
    await expect(page.locator('.route-count')).not.toHaveText('0 条线路')
    await expect(page.getByText('还没有业务线路')).toHaveCount(0)

    await page.unroute('**/api/business-routes')
    await page.getByRole('button', { name: '重新读取' }).click()
    await expect(page.locator('.business-route-record')).toHaveCount(6)
    await expect(page.locator('.route-count')).toHaveText('6 条线路')

    await page.route('**/api/business-routes', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: '隔离数据库查询异常' }) }))
    await page.reload()
    await expect(page.getByText('线路列表读取失败')).toBeVisible()
    await expect(page.getByText('隔离数据库查询异常')).toBeVisible()
    await expect(page.locator('.route-count')).toHaveText('加载失败')
    await page.screenshot({ path: `${evidenceDir}/task1-route-load-error.png`, fullPage: true })
  })

  test('a successful empty list is the only state that shows zero', async ({ page }) => {
    await reachLogin(page)
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.route('**/api/business-routes', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
    await page.getByRole('button', { name: '安全登录' }).click()
    await expect(page.getByText('还没有业务线路')).toBeVisible()
    await expect(page.locator('.route-count')).toHaveText('0 条线路')
  })

  test('invalid contract is reported and 401 returns to login', async ({ page }) => {
    await reachLogin(page)
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.route('**/api/business-routes', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"routes":[]}' }))
    await page.getByRole('button', { name: '安全登录' }).click()
    await expect(page.getByText('线路列表格式不正确')).toBeVisible()

    await page.unroute('**/api/business-routes')
    await page.route('**/api/business-routes', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: '登录已过期' }) }))
    await page.getByRole('button', { name: '重新读取' }).click()
    await expect(page.getByRole('heading', { name: '登录私人线路库' })).toBeVisible()
    await expect(page.getByText('登录已过期')).toBeVisible()
  })

  test('search cancellation keeps the newest result and 403 is retryable by the user', async ({ page }) => {
    await authenticate(page)
    await page.route('**/api/business-routes/search/all**', async (route) => {
      const query = new URL(route.request().url()).searchParams.get('q')
      if (query === 'slow') await delayedJson(route, { query: 'slow', total: 0, truncated: false, results: [] }, 1_000)
      else if (query === 'forbidden') await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ detail: '无权读取该搜索' }) })
      else await route.fallback()
    })

    const search = page.getByRole('searchbox', { name: '搜索业务线路' })
    await search.fill('slow')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await search.fill('示例交换点 B')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.active-query')).toContainText('示例交换点 B')
    await expect(page.locator('.business-route-record')).not.toHaveCount(0)

    await search.fill('forbidden')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.getByText('无权读取该搜索')).toBeVisible()
    await expect(page.getByText('线路搜索失败')).toBeVisible()
    await expect(page.getByText('没有找到匹配线路')).toHaveCount(0)
  })
})
