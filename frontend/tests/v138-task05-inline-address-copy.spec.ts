import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    const username = process.env.DX_GLXT_USERNAME || 'e2e_admin'
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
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

async function createFixture(page: Page, body: Record<string, string>) {
  await page.evaluate(async (payload) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const response = await fetch('/api/accounting/resources', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token },
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error(`fixture create failed: ${response.status}`)
  }, body)
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`resource cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`merchant cleanup failed: ${response.status}`)
    }
  }, prefix)
}

function fixtureRow(page: Page, name: string) {
  return page.locator('.accounting-resource-record').filter({ hasText: name }).first()
}

function copyButton(row: Locator) {
  return row.locator('.resource-address-copy')
}

async function expectCopied(page: Page, row: Locator, address: string, trigger: 'click' | 'Enter' | 'Space') {
  const button = copyButton(row)
  await expect(button).toHaveAttribute('aria-label', `复制 IP / 地址：${address}`)
  if (trigger === 'click') await button.click()
  else {
    await button.focus()
    await button.press(trigger)
  }
  await expect(button).toHaveAttribute('data-copied', 'true')
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(address)
}

test('copies exact list addresses without toggling resource rows', async ({ page, context }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V138_TASK05_${Date.now()}`
  const merchant = `${prefix}_MERCHANT`
  const ipv4Name = `${prefix}_IPV4`
  const ipv6Name = `${prefix}_IPV6_EXPIRED`
  const domainName = `${prefix}_DOMAIN`
  const emptyName = `${prefix}_EMPTY`
  const ipv4 = '192.0.2.81'
  const ipv6 = '2001:db8:abcd:12::81'
  const domain = 'node-81.example.test'
  const consoleErrors: string[] = []
  const networkFailures: string[] = []

  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('requestfailed', (request) => networkFailures.push(`${request.method()} ${request.url()}`))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await createFixture(page, { name: ipv4Name, merchant_name: merchant, address: `  ${ipv4}  `, expires_on: '2099-12-31' })
    await createFixture(page, { name: ipv6Name, merchant_name: merchant, address: ipv6, expires_on: '2000-01-01' })
    await createFixture(page, { name: domainName, merchant_name: merchant, address: domain, expires_on: '2099-12-31' })
    await createFixture(page, { name: emptyName, merchant_name: merchant, expires_on: '2099-12-31' })
    await page.reload()
    networkFailures.length = 0

    const ipv4Row = fixtureRow(page, ipv4Name)
    await expect(ipv4Row).not.toHaveClass(/expanded/)
    const rowHeightBeforeCopy = (await ipv4Row.boundingBox())?.height
    await expectCopied(page, ipv4Row, ipv4, 'click')
    await expect(ipv4Row).not.toHaveClass(/expanded/)
    expect((await ipv4Row.boundingBox())?.height).toBe(rowHeightBeforeCopy)

    if (!mobile) {
      for (const width of [1920, 1440, 1366]) {
        await page.setViewportSize({ width, height: width === 1366 ? 768 : 900 })
        const buttonBox = await copyButton(ipv4Row).boundingBox()
        expect(buttonBox?.width).toBe(22)
        expect(buttonBox?.height).toBe(22)
        expect(await ipv4Row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      }
    }

    await ipv4Row.locator('.accounting-resource-summary').click()
    await expect(ipv4Row).toHaveClass(/expanded/)
    await expectCopied(page, ipv4Row, ipv4, 'Enter')
    await expect(ipv4Row).toHaveClass(/expanded/)

    await expectCopied(page, fixtureRow(page, domainName), domain, 'Space')
    await expect(fixtureRow(page, emptyName).locator('.resource-address-copy')).toHaveCount(0)
    await expect(fixtureRow(page, emptyName).locator('.resource-address-summary')).toHaveText('未记录')

    await page.getByRole('button', { name: '按商家' }).click()
    const merchantGroup = page.locator('.accounting-merchant-groups > section').filter({ hasText: merchant })
    await merchantGroup.locator('> button').click()
    await expectCopied(page, fixtureRow(page, domainName), domain, 'click')

    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await page.getByRole('button', { name: '按服务器' }).click()
    const ipv6Row = fixtureRow(page, ipv6Name)
    await expectCopied(page, ipv6Row, ipv6, 'click')
    await expect(ipv6Row).not.toHaveClass(/expanded/)

    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        configurable: true,
        value: () => Promise.reject(new Error('expected clipboard failure')),
      })
    })
    await copyButton(ipv6Row).click()
    await expect(ipv6Row.getByRole('alert')).toHaveText('复制失败，请重试')
    await expect(ipv6Row).not.toHaveClass(/expanded/)
    expect(consoleErrors).toEqual([])
    expect(networkFailures).toEqual([])
  } finally {
    await cleanupFixtures(page, prefix)
  }
})
