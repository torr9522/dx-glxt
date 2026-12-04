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
    await page.getByLabel('用户名').fill(process.env.DX_GLXT_USERNAME || 'e2e_admin')
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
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

function shanghaiDateOffset(days: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return new Date(Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day) + days, 12))
    .toISOString().slice(0, 10)
}

type FixtureInput = { name: string; merchant_name: string; expires_on: string; account?: string }

async function createFixtures(page: Page, fixtures: FixtureInput[]) {
  return page.evaluate(async (items) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token }
    const ids: Record<string, string> = {}
    for (const item of items) {
      const response = await fetch('/api/accounting/resources', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify({ ...item, billing_cycle: '月付' }),
      })
      if (!response.ok) throw new Error(`quick-edit fixture creation failed: ${response.status}`)
      ids[item.name] = (await response.json()).id
    }
    return ids
  }, fixtures)
}

async function cleanupFixtures(page: Page, prefix: string) {
  await page.evaluate(async (fixturePrefix) => {
    const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
    if (!auth.authenticated || !auth.csrf_token) return
    const headers = { 'X-CSRF-Token': auth.csrf_token }
    const resources = await fetch('/api/accounting/resources?view=all', { credentials: 'same-origin' }).then((response) => response.json())
    for (const resource of resources.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/resources/${resource.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`quick-edit cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`quick-edit merchant cleanup failed: ${response.status}`)
    }
  }, prefix)
}

function row(page: Page, name: string) {
  return page.locator('.accounting-resource-record').filter({ hasText: name }).first()
}

async function search(page: Page, query: string) {
  await page.getByRole('searchbox', { name: '搜索服务器资源' }).fill(query)
  await page.locator('.accounting-search').getByRole('button', { name: '搜索', exact: true }).click()
}

async function wheelUntilVisible(page: Page, target: Locator) {
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('viewport is required')
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const box = await target.boundingBox()
    if (box && box.y >= 60 && box.y + Math.min(box.height, 60) <= viewport.height - 80) return
    await page.mouse.move(viewport.width - 35, viewport.height / 2)
    await page.mouse.wheel(0, box && box.y < 60 ? -480 : 480)
  }
  throw new Error('quick edit button did not become visible through wheel scrolling')
}

async function top(target: Locator) {
  const box = await target.boundingBox()
  if (!box) throw new Error('resource row is not rendered')
  return box.y
}

async function activate(locator: Locator, mobile: boolean) {
  if (mobile) {
    const receivesPointer = await locator.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      return hit === element || element.contains(hit)
    })
    expect(receivesPointer).toBe(true)
    await locator.focus()
    await locator.press('Enter')
  } else await locator.click()
}

async function expectActionsAligned(page: Page, target: Locator) {
  const header = await page.locator('.accounting-table-head > span').nth(5).boundingBox()
  const actions = await target.locator('.resource-quick-actions').boundingBox()
  const edit = await target.locator('.resource-edit-quick').boundingBox()
  const renew = await target.locator('.resource-renew-quick').boundingBox()
  expect(header).not.toBeNull()
  expect(actions).not.toBeNull()
  expect(edit).not.toBeNull()
  expect(renew).not.toBeNull()
  expect(Math.abs(header!.x - actions!.x)).toBeLessThanOrEqual(1)
  expect(edit!.x + edit!.width).toBeLessThanOrEqual(renew!.x)
  expect(renew!.x + renew!.width).toBeLessThanOrEqual(actions!.x + actions!.width + 1)
}

test('quick edit preserves collapsed and expanded state without toggling the row or renewal', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V1310_TASK02_A_${Date.now()}`
  const merchant = `${prefix}_MERCHANT`
  const names = Array.from({ length: 16 }, (_, index) => `${prefix}_ROW_${String(index).padStart(2, '0')}`)
  const unexpectedConsoleErrors: string[] = []
  const networkFailures: string[] = []
  let injectingExpectedSaveFailure = false
  page.on('console', (message) => {
    if (message.type() === 'error' && !injectingExpectedSaveFailure) unexpectedConsoleErrors.push(message.text())
  })
  page.on('requestfailed', (request) => networkFailures.push(`${request.method()} ${request.url()}`))

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    const ids = await createFixtures(page, names.map((name) => ({ name, merchant_name: merchant, expires_on: shanghaiDateOffset(30) })))
    await page.reload()
    await search(page, prefix)
    const target = row(page, names[15])
    const edit = target.locator('.resource-edit-quick')
    const renew = target.locator('.resource-renew-quick')
    await wheelUntilVisible(page, edit)
    const collapsedTop = await top(target)
    await edit.click()
    let dialog = page.getByRole('dialog', { name: `编辑资源：${names[15]}` })
    await expect(dialog).toBeVisible()
    await expect(target).not.toHaveClass(/expanded/)
    await expect(page.getByRole('dialog', { name: new RegExp(`续期资源：${names[15]}`) })).toHaveCount(0)
    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(edit).toBeFocused()
    await expect(target).not.toHaveClass(/expanded/)
    expect(Math.abs((await top(target)) - collapsedTop)).toBeLessThanOrEqual(2)

    await edit.focus()
    await edit.press('Enter')
    dialog = page.getByRole('dialog', { name: `编辑资源：${names[15]}` })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: '取消' }).click()
    await edit.press(' ')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('账号').fill(`${prefix}_UPDATED_ACCOUNT`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(target).not.toHaveClass(/expanded/)
    await expect(edit).toBeFocused()
    await expect(target.locator('.resource-merchant-summary small')).toHaveText(`${prefix}_UPDATED_ACCOUNT`)

    await target.locator('.accounting-resource-summary').click()
    await expect(target).toHaveClass(/expanded/)
    await wheelUntilVisible(page, edit)
    const expandedTop = await top(target)
    await edit.click()
    dialog = page.getByRole('dialog', { name: `编辑资源：${names[15]}` })
    injectingExpectedSaveFailure = true
    await page.route(`**/api/accounting/resources/${ids[names[15]]}`, async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'EXPECTED_QUICK_EDIT_FAILURE' }) })
      } else await route.continue()
    }, { times: 1 })
    await dialog.getByLabel('资源备注').fill(`${prefix}_UNSAVED`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog.getByText('EXPECTED_QUICK_EDIT_FAILURE')).toBeVisible()
    await expect(dialog.getByLabel('资源备注')).toHaveValue(`${prefix}_UNSAVED`)
    injectingExpectedSaveFailure = false
    await expect(target).toHaveClass(/expanded/)
    await expect(page.getByRole('dialog', { name: new RegExp(`续期资源：${names[15]}`) })).toHaveCount(0)
    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(target).toHaveClass(/expanded/)
    await expect(edit).toBeFocused()
    expect(Math.abs((await top(target)) - expandedTop)).toBeLessThanOrEqual(2)
    await expect(renew).toBeVisible()

    if (!mobile) {
      for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768]]) {
        await page.setViewportSize({ width, height })
        await expectActionsAligned(page, target)
      }
    } else {
      expect(await target.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      const editBox = await edit.boundingBox()
      const renewBox = await renew.boundingBox()
      expect(editBox).not.toBeNull()
      expect(renewBox).not.toBeNull()
      expect(editBox!.x + editBox!.width).toBeLessThanOrEqual(renewBox!.x)
    }
    expect(unexpectedConsoleErrors).toEqual([])
    expect(networkFailures).toEqual([])
  } finally {
    await cleanupFixtures(page, prefix)
  }
})

test('shares quick edit across search, merchant grouping and expired resources', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const mobile = testInfo.project.name === 'mobile-chromium'
  const prefix = `E2E_TEST_V1310_TASK02_B_${Date.now()}`
  const merchant = `${prefix}_MERCHANT`
  const overviewName = `${prefix}_OVERVIEW`
  const expiredName = `${prefix}_EXPIRED`

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await createFixtures(page, [
      { name: overviewName, merchant_name: merchant, expires_on: shanghaiDateOffset(30) },
      { name: expiredName, merchant_name: merchant, expires_on: shanghaiDateOffset(-8) },
    ])
    await page.reload()
    await search(page, overviewName)
    let target = row(page, overviewName)
    await expect(target.locator('.resource-edit-quick')).toHaveAttribute('aria-label', `编辑 ${overviewName}`)
    await wheelUntilVisible(page, target.locator('.resource-edit-quick'))
    await activate(target.locator('.resource-edit-quick'), mobile)
    let dialog = page.getByRole('dialog', { name: `编辑资源：${overviewName}` })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: '关闭资源编辑器' }).click()
    await expect(page.getByRole('searchbox', { name: '搜索服务器资源' })).toHaveValue(overviewName)

    await page.getByRole('button', { name: '返回全部资源' }).click()
    await page.getByRole('button', { name: '按商家' }).click()
    const group = page.locator('.accounting-merchant-groups > section > button').filter({ hasText: merchant }).first()
    await group.click()
    target = row(page, overviewName)
    await wheelUntilVisible(page, target.locator('.resource-edit-quick'))
    await activate(target.locator('.resource-edit-quick'), mobile)
    dialog = page.getByRole('dialog', { name: `编辑资源：${overviewName}` })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: '关闭资源编辑器' }).click()
    await expect(page.getByRole('button', { name: '按商家' })).toHaveClass(/active/)

    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await page.getByRole('button', { name: '按服务器' }).click()
    await search(page, expiredName)
    target = row(page, expiredName)
    await expect(target).not.toHaveClass(/expanded/)
    await wheelUntilVisible(page, target.locator('.resource-edit-quick'))
    await activate(target.locator('.resource-edit-quick'), mobile)
    dialog = page.getByRole('dialog', { name: `编辑资源：${expiredName}` })
    await dialog.getByLabel('账号').fill(`${prefix}_EXPIRED_ACCOUNT`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(target).not.toHaveClass(/expanded/)
    await expect(target.locator('.resource-edit-quick')).toBeFocused()
    await expect(target.locator('.resource-merchant-summary small')).toHaveText(`${prefix}_EXPIRED_ACCOUNT`)
  } finally {
    await cleanupFixtures(page, prefix)
  }
})
