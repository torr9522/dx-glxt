import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(process.env.DX_GLXT_USERNAME || 'e2e_admin')
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

function shanghaiDateOffset(days: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const shifted = new Date(Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day) + days, 12))
  return shifted.toISOString().slice(0, 10)
}

async function openAccounting(page: Page, mobile: boolean) {
  if (mobile) await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
  else {
    const group = page.locator('.sidebar').getByRole('button', { name: '记账系统' })
    if (await group.getAttribute('aria-expanded') === 'false') await group.click()
    await page.locator('.sidebar').getByRole('link', { name: '资源总览' }).click()
  }
  await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
}

async function openScope(page: Page, mobile: boolean, scope: 'overview' | 'expired') {
  const name = scope === 'expired' ? '过期资源' : '资源总览'
  if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name }).tap()
  else await page.locator('.sidebar').getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { name: scope === 'expired' ? '过期资源' : '记账总览' })).toBeVisible()
}

async function createFixtures(page: Page, prefix: string, merchant: string) {
  return page.evaluate(async ({ fixturePrefix, merchantName, dates }) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token }
    const fixtures = [
      ['TODAY', dates.today],
      ['DAY1', dates.day1],
      ['DAY7', dates.day7],
      ['DAY8_RENEW', dates.day8],
      ['DAY8_CLEAR', dates.day8],
      ['FUTURE_ARCHIVE', dates.future],
      ['UNDATED', null],
      ['DAY8_DELETE', dates.day8],
    ]
    const ids: Record<string, string> = {}
    for (const [suffix, expires_on] of fixtures) {
      const response = await fetch('/api/accounting/resources', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify({
          name: `${fixturePrefix}_${suffix}`,
          merchant_name: merchantName,
          billing_cycle: '月付',
          expires_on,
          address: `198.51.100.${20 + Object.keys(ids).length}`,
        }),
      })
      if (!response.ok) throw new Error(`expired-view fixture creation failed: ${response.status}`)
      ids[suffix as string] = (await response.json()).id
    }
    return ids
  }, {
    fixturePrefix: prefix,
    merchantName: merchant,
    dates: {
      today: shanghaiDateOffset(0),
      day1: shanghaiDateOffset(-1),
      day7: shanghaiDateOffset(-7),
      day8: shanghaiDateOffset(-8),
      future: shanghaiDateOffset(8),
    },
  })
}

async function cleanupFixtures(page: Page, prefix: string, merchant: string) {
  await page.evaluate(async ({ fixturePrefix, merchantName }) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`expired-view cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const item of merchants.filter((entry: { name: string }) => entry.name === merchantName)) {
      const response = await fetch(`/api/accounting/merchants/${item.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`expired-view merchant cleanup failed: ${response.status}`)
    }
  }, { fixturePrefix: prefix, merchantName: merchant })
}

function row(page: Page, name: string) {
  return page.locator('.accounting-resource-record').filter({ hasText: name }).first()
}

async function search(page: Page, value: string) {
  await page.getByRole('searchbox', { name: '搜索服务器资源' }).fill(value)
  await page.locator('.accounting-search').getByRole('button', { name: '搜索', exact: true }).click()
}

test.describe('v1.3.8 task 02 expired Resource derived view', () => {
  let prefix = ''
  let merchant = ''

  test.afterEach(async ({ page }) => {
    if (prefix) await cleanupFixtures(page, prefix, merchant)
    prefix = ''
    merchant = ''
  })

  test('keeps scopes mutually exclusive and reclassifies the same Resource after edits and renewal', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const mobile = testInfo.project.name === 'mobile-chromium'
    const consoleErrors: string[] = []
    const failedRequests: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('requestfailed', (request) => failedRequests.push(`${request.method()} ${request.url()}`))
    prefix = `E2E_TEST_V138_TASK02_${testInfo.project.name}_${Date.now()}`
    merchant = `${prefix}_MERCHANT`

    await authenticate(page)
    await openAccounting(page, mobile)
    const ids = await createFixtures(page, prefix, merchant)
    await page.reload()
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()

    await expect(page.locator('.accounting-stats article').nth(0)).toContainText('8')
    await expect(page.locator('.accounting-stats article').nth(1)).toContainText('1')
    await expect(page.locator('.accounting-stats article').nth(2)).toContainText('5')
    await expect(page.locator('.accounting-resource-record').filter({ hasText: prefix })).toHaveCount(5)
    await expect(row(page, `${prefix}_DAY7`)).toBeVisible()
    await expect(row(page, `${prefix}_DAY8_RENEW`)).toHaveCount(0)

    await openScope(page, mobile, 'expired')
    await expect(page).toHaveURL(/\/accounting\/expired$/)
    await expect(page.locator('.accounting-resource-record').filter({ hasText: prefix })).toHaveCount(3)
    await page.goBack()
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    await page.goForward()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()

    await search(page, prefix)
    await expect(page.locator('.accounting-resource-record')).toHaveCount(3)
    await page.getByRole('button', { name: '返回全部资源' }).click()
    await page.getByRole('button', { name: '按商家' }).click()
    const group = page.locator('.accounting-merchant-groups > section').filter({ hasText: merchant })
    await expect(group).toContainText('3 条资源')
    await group.locator(':scope > button').click()
    await expect(group.locator('.accounting-resource-record')).toHaveCount(3)
    await page.getByRole('button', { name: '按服务器' }).click()

    let target = row(page, `${prefix}_DAY8_RENEW`)
    await target.getByRole('button', { name: `续期 ${prefix}_DAY8_RENEW` }).click()
    let dialog = page.getByRole('dialog', { name: `续期资源：${prefix}_DAY8_RENEW` })
    await dialog.getByLabel('本次续期周期').selectOption('月付')
    await dialog.getByRole('button', { name: '确认续期' }).click()
    await expect(target).toHaveCount(0)

    target = row(page, `${prefix}_DAY8_CLEAR`)
    await target.locator('.accounting-resource-summary').click()
    await target.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: /编辑资源/ })
    await dialog.getByLabel('到期日期', { exact: true }).fill('')
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(target).toHaveCount(0)

    await openScope(page, mobile, 'overview')
    await expect(row(page, `${prefix}_DAY8_RENEW`)).toBeVisible()
    await expect(row(page, `${prefix}_DAY8_CLEAR`)).toBeVisible()
    target = row(page, `${prefix}_FUTURE_ARCHIVE`)
    await target.locator('.accounting-resource-summary').click()
    await target.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: /编辑资源/ })
    await dialog.getByLabel('到期日期', { exact: true }).fill(shanghaiDateOffset(-8))
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(target).toHaveCount(0)

    await openScope(page, mobile, 'expired')
    await expect(row(page, `${prefix}_FUTURE_ARCHIVE`)).toBeVisible()
    target = row(page, `${prefix}_DAY8_DELETE`)
    await target.locator('.accounting-resource-summary').click()
    page.once('dialog', (confirmation) => confirmation.accept())
    await target.getByRole('button', { name: '删除' }).click()
    await expect(target).toHaveCount(0)

    const final = await page.evaluate(async (fixturePrefix) => {
      const all = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
      const overview = await fetch('/api/accounting/resources?view=overview', { credentials: 'same-origin' }).then((response) => response.json())
      const expired = await fetch('/api/accounting/resources?view=expired', { credentials: 'same-origin' }).then((response) => response.json())
      const own = (items: { id: string; name: string }[]) => items.filter((item) => item.name.startsWith(fixturePrefix)).map((item) => item.id)
      return { all: own(all), overview: own(overview), expired: own(expired) }
    }, prefix)
    expect(final.all).toHaveLength(7)
    expect(new Set(final.overview).size + new Set(final.expired).size).toBe(7)
    expect(final.overview.filter((id) => final.expired.includes(id))).toEqual([])
    expect(final.all).toContain(ids.DAY8_RENEW)
    expect(final.all).toContain(ids.DAY8_CLEAR)
    expect(final.all).toContain(ids.FUTURE_ARCHIVE)
    expect(final.all).not.toContain(ids.DAY8_DELETE)
    expect(consoleErrors).toEqual([])
    expect(failedRequests).toEqual([])
  })
})
