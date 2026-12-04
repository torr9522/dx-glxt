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

async function auth(page: Page) {
  return page.evaluate(() => fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json()))
}

async function createMerchants(page: Page, names: string[]) {
  const csrf = await auth(page)
  const result = []
  for (const name of names) {
    const response = await page.evaluate(async ({ merchantName, token }) => {
      const request = await fetch('/api/accounting/merchants', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ name: merchantName }),
      })
      if (!request.ok) throw new Error('merchant fixture create failed: ' + request.status)
      return request.json()
    }, { merchantName: name, token: csrf.csrf_token })
    result.push(response)
  }
  return result
}

async function listMerchants(page: Page) {
  return page.evaluate(() => fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json()))
}

async function listResources(page: Page) {
  return page.evaluate(() => fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json()))
}

async function cleanup(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const session = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!session.authenticated || !session.csrf_token) return
    const headers = { 'X-CSRF-Token': session.csrf_token }
    const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      await fetch('/api/accounting/resources/' + resource.id, { method: 'DELETE', credentials: 'same-origin', headers })
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      await fetch('/api/accounting/merchants/' + merchant.id, { method: 'DELETE', credentials: 'same-origin', headers })
    }
  }, prefix)
}

async function openEditor(page: Page) {
  await page.getByRole('button', { name: '新增资源' }).first().click()
  return page.getByRole('dialog', { name: '新增服务器资源' })
}

async function expectPopupBounds(dialog: Locator) {
  const input = dialog.getByLabel('商家', { exact: true })
  const listbox = dialog.getByRole('listbox', { name: '商家选项' })
  const inputBox = await input.boundingBox()
  const listBox = await listbox.boundingBox()
  const dialogBox = await dialog.boundingBox()
  const footerBox = await dialog.locator('.accounting-resource-form > footer').boundingBox()
  expect(inputBox).not.toBeNull()
  expect(listBox).not.toBeNull()
  expect(dialogBox).not.toBeNull()
  expect(footerBox).not.toBeNull()
  expect(Math.abs(inputBox!.x - listBox!.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(inputBox!.width - listBox!.width)).toBeLessThanOrEqual(1)
  expect(listBox!.x).toBeGreaterThanOrEqual(dialogBox!.x)
  expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 1)
  expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(footerBox!.y)
}

test('searches existing merchants with bounded mouse and keyboard interaction', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = 'E2E_TEST_V139_TASK04_A_' + Date.now()
  const chinese = prefix + '_云商上海'
  const english = prefix + '_Example Cloud'
  const names = [chinese, english, ...Array.from({ length: 28 }, (_, index) => prefix + '_Merchant_' + String(index).padStart(2, '0'))]
  const consoleErrors: string[] = []
  const networkFailures: string[] = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('requestfailed', (request) => networkFailures.push(request.method() + ' ' + request.url()))

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    const merchants = await createMerchants(page, names)
    await page.reload()
    let dialog = await openEditor(page)
    const merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.focus()
    const listbox = dialog.getByRole('listbox', { name: '商家选项' })
    await expect(listbox).toBeVisible()
    await expect(listbox.getByRole('option')).toHaveCount(names.length)
    expect(await listbox.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
    await expectPopupBounds(dialog)
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)

    await merchantInput.press('ArrowUp')
    await expect(listbox.getByRole('option').last()).toHaveClass(/active/)
    await merchantInput.press('Escape')

    await merchantInput.fill('Example Cloud')
    await merchantInput.press('ArrowDown')
    await merchantInput.press('Enter')
    await expect(merchantInput).toHaveValue(english)
    await merchantInput.click()
    await merchantInput.press('Escape')
    await expect(listbox).toHaveCount(0)

    await merchantInput.fill('云商')
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(2)
    await dialog.getByRole('option', { name: new RegExp(chinese) }).click()
    await expect(merchantInput).toHaveValue(chinese)
    await dialog.getByLabel('资源名称 *').fill(prefix + '_RESOURCE')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    const stored = (await listResources(page)).find((resource: { name: string }) => resource.name === prefix + '_RESOURCE')
    const selected = merchants.find((merchant: { name: string }) => merchant.name === chinese)
    expect(stored.merchant_id).toBe(selected.id)
    expect((await listMerchants(page)).length).toBe(names.length)

    const row = page.locator('.accounting-resource-record').filter({ hasText: prefix + '_RESOURCE' }).first()
    await row.locator('.accounting-resource-summary').click()
    await row.locator('[data-resource-edit="detail"]').click()
    dialog = page.getByRole('dialog', { name: '编辑资源：' + prefix + '_RESOURCE' })
    await dialog.getByLabel('商家', { exact: true }).focus()
    await expect(dialog.getByRole('option', { name: new RegExp(chinese) })).toHaveAttribute('aria-selected', 'true')
    await dialog.getByRole('button', { name: '清空商家' }).click()
    await dialog.getByRole('button', { name: '保存修改' }).click()
    const cleared = (await listResources(page)).find((resource: { name: string }) => resource.name === prefix + '_RESOURCE')
    expect(cleared.merchant_id).toBeNull()
    expect(consoleErrors).toEqual([])
    expect(networkFailures).toEqual([])
  } finally {
    await cleanup(page, prefix)
  }
})

test('requires explicit new-merchant confirmation and prevents normalized duplicates', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = 'E2E_TEST_V139_TASK04_B_' + Date.now()
  const existing = prefix + '_Existing Merchant'
  const unconfirmed = prefix + '_Unconfirmed'
  const newName = prefix + '_New Merchant'
  const cancelled = prefix + '_Cancelled'
  let resourceWrites = 0
  page.on('request', (request) => {
    if (/\/api\/accounting\/resources(?:\/[^/]+)?$/.test(new URL(request.url()).pathname) && ['POST', 'PUT'].includes(request.method())) resourceWrites += 1
  })

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    const [existingMerchant] = await createMerchants(page, [existing])
    await page.reload()
    const baseline = (await listMerchants(page)).length
    let dialog = await openEditor(page)
    let merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.fill(unconfirmed)
    await expect(dialog.locator('.merchant-create-option')).toContainText('新增商家“' + unconfirmed + '”')
    await merchantInput.press('Tab')
    await expect(dialog.getByRole('listbox')).toHaveCount(0)
    await dialog.getByLabel('资源名称 *').fill(prefix + '_BLOCKED_RESOURCE')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    await expect(dialog.getByText('请选择已有商家，或明确选择新增商家')).toBeVisible()
    expect(resourceWrites).toBe(0)
    expect((await listMerchants(page)).length).toBe(baseline)
    await dialog.getByRole('button', { name: '取消' }).click()

    dialog = await openEditor(page)
    merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.fill('   ')
    await expect(dialog.locator('.merchant-create-option')).toHaveCount(0)
    await merchantInput.fill(cancelled)
    await dialog.locator('.merchant-create-option').click()
    await expect(dialog.getByText('保存时新增商家“' + cancelled + '”')).toBeVisible()
    await dialog.getByRole('button', { name: '取消' }).click()
    expect((await listMerchants(page)).length).toBe(baseline)

    dialog = await openEditor(page)
    merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.fill('  ' + newName + '  ')
    await dialog.locator('.merchant-create-option').click()
    await dialog.getByLabel('资源名称 *').fill(prefix + '_NEW_RESOURCE')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    const afterNew = await listMerchants(page)
    expect(afterNew.length).toBe(baseline + 1)
    expect(afterNew.filter((merchant: { name: string }) => merchant.name === newName)).toHaveLength(1)

    dialog = await openEditor(page)
    merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.fill('  ' + existing.toLocaleLowerCase() + '  ')
    await expect(dialog.locator('.merchant-create-option')).toHaveCount(0)
    await dialog.getByLabel('资源名称 *').fill(prefix + '_EXISTING_RESOURCE')
    await dialog.getByRole('button', { name: '新增资源' }).click()
    const duplicateSafe = (await listResources(page)).find((resource: { name: string }) => resource.name === prefix + '_EXISTING_RESOURCE')
    expect(duplicateSafe.merchant_id).toBe(existingMerchant.id)
    expect((await listMerchants(page)).length).toBe(baseline + 1)
  } finally {
    await cleanup(page, prefix)
  }
})
