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

type FixtureInput = {
  name: string
  merchant_name: string
  expires_on: string
  notes?: string
}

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
      if (!response.ok) throw new Error(`edit-context fixture creation failed: ${response.status}`)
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
      if (!response.ok && response.status !== 404) throw new Error(`edit-context cleanup failed: ${response.status}`)
    }
    const merchants = await fetch('/api/accounting/merchants', { credentials: 'same-origin' }).then((response) => response.json())
    for (const merchant of merchants.filter((item: { name: string }) => item.name.startsWith(fixturePrefix))) {
      const response = await fetch(`/api/accounting/merchants/${merchant.id}`, { method: 'DELETE', credentials: 'same-origin', headers })
      if (!response.ok && response.status !== 404) throw new Error(`edit-context merchant cleanup failed: ${response.status}`)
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
    if (box && box.y >= 70 && box.y + Math.min(box.height, 80) <= viewport.height - 20) return
    await page.mouse.move(viewport.width - 40, viewport.height / 2)
    await page.mouse.wheel(0, box && box.y < 70 ? -480 : 480)
  }
  throw new Error('resource row did not become visible through wheel scrolling')
}

async function rowTop(target: Locator) {
  const box = await target.boundingBox()
  if (!box) throw new Error('resource row is not rendered')
  return box.y
}

async function prepareDetailEditor(target: Locator, mobile: boolean) {
  const edit = target.locator('[data-resource-edit="detail"]')
  if (mobile) await edit.focus()
}

async function activateDetailEditor(target: Locator, mobile: boolean) {
  const edit = target.locator('[data-resource-edit="detail"]')
  if (mobile) await edit.press('Enter')
  else await edit.click()
}

async function openDetailEditor(target: Locator, mobile: boolean) {
  if (await target.getAttribute('class').then((value) => !value?.includes('expanded'))) {
    await target.locator('.accounting-resource-summary').click()
  }
  await expect(target).toHaveClass(/expanded/)
  await prepareDetailEditor(target, mobile)
  await activateDetailEditor(target, mobile)
}

async function expectAnchorAndFocus(target: Locator, beforeTop: number) {
  await expect(target).toHaveClass(/expanded/)
  await expect(target.locator('[data-resource-edit="detail"]')).toBeFocused()
  expect(Math.abs((await rowTop(target)) - beforeTop)).toBeLessThanOrEqual(2)
}

test('preserves top, middle and bottom detail-edit context across cancel, failure and save', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const prefix = `E2E_TEST_V1310_TASK01_A_${Date.now()}`
  const mobile = testInfo.project.name === 'mobile-chromium'
  const merchant = `${prefix}_MERCHANT`
  const names = Array.from({ length: 18 }, (_, index) => `${prefix}_ROW_${String(index).padStart(2, '0')}`)
  const consoleErrors: string[] = []
  const networkFailures: string[] = []
  let injectingExpectedSaveFailure = false
  page.on('console', (message) => {
    if (message.type() === 'error' && !injectingExpectedSaveFailure) consoleErrors.push(message.text())
  })
  page.on('requestfailed', (request) => networkFailures.push(`${request.method()} ${request.url()}`))

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    const ids = await createFixtures(page, names.map((name) => ({ name, merchant_name: merchant, expires_on: shanghaiDateOffset(30) })))
    await page.reload()
    await search(page, prefix)

    for (const name of [names[0], names[8]]) {
      const target = row(page, name)
      await wheelUntilVisible(page, target)
      await target.locator('.accounting-resource-summary').click()
      await wheelUntilVisible(page, target.locator('[data-resource-edit="detail"]'))
      await prepareDetailEditor(target, mobile)
      const beforeTop = await rowTop(target)
      const historyLength = await page.evaluate(() => history.length)
      await activateDetailEditor(target, mobile)
      const dialog = page.getByRole('dialog', { name: `编辑资源：${name}` })
      await dialog.getByLabel('资源备注').fill(`${prefix}_CANCELLED`)
      await dialog.getByRole('button', { name: '取消' }).click()
      await expect(dialog).toHaveCount(0)
      await expectAnchorAndFocus(target, beforeTop)
      expect(await page.evaluate(() => history.length)).toBe(historyLength)
      await target.locator('.accounting-resource-summary').click()
    }

    const failureTarget = row(page, names[12])
    await wheelUntilVisible(page, failureTarget)
    await failureTarget.locator('.accounting-resource-summary').click()
    await wheelUntilVisible(page, failureTarget.locator('[data-resource-edit="detail"]'))
    await prepareDetailEditor(failureTarget, mobile)
    const failureTop = await rowTop(failureTarget)
    await activateDetailEditor(failureTarget, mobile)
    injectingExpectedSaveFailure = true
    await page.route(`**/api/accounting/resources/${ids[names[12]]}`, async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'EXPECTED_TEST_FAILURE' }) })
      } else await route.continue()
    }, { times: 1 })
    let dialog = page.getByRole('dialog', { name: `编辑资源：${names[12]}` })
    await dialog.getByLabel('资源备注').fill(`${prefix}_UNSAVED_INPUT`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('资源备注')).toHaveValue(`${prefix}_UNSAVED_INPUT`)
    await expect(dialog.getByText('EXPECTED_TEST_FAILURE')).toBeVisible()
    injectingExpectedSaveFailure = false
    await expect(failureTarget).toHaveClass(/expanded/)
    await dialog.getByRole('button', { name: '取消' }).click()
    await expectAnchorAndFocus(failureTarget, failureTop)

    const target = row(page, names[17])
    await wheelUntilVisible(page, target)
    if (!(await target.getAttribute('class'))?.includes('expanded')) await target.locator('.accounting-resource-summary').click()
    await wheelUntilVisible(page, target.locator('[data-resource-edit="detail"]'))
    await prepareDetailEditor(target, mobile)
    const beforeTop = await rowTop(target)
    const beforeScroll = await page.evaluate(() => scrollY)
    const historyLength = await page.evaluate(() => history.length)
    await activateDetailEditor(target, mobile)
    dialog = page.getByRole('dialog', { name: `编辑资源：${names[17]}` })
    await dialog.getByLabel('资源备注').fill(`${prefix}_SAVED_NOTE`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(dialog).toHaveCount(0)
    await expectAnchorAndFocus(target, beforeTop)
    await expect(target.locator('.resource-notes')).toHaveText(`${prefix}_SAVED_NOTE`)
    await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(1)
    expect(await target.getAttribute('data-resource-id')).toBe(ids[names[17]])
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(Math.max(0, beforeScroll - 20))
    expect(await page.evaluate(() => history.length)).toBe(historyLength)
    await expect(page.locator('.active-query')).toContainText(prefix)
    expect(consoleErrors).toEqual([])
    expect(networkFailures).toEqual([])
  } finally {
    await cleanupFixtures(page, prefix)
  }
})

test('preserves search and merchant grouping while allowing edited resources to move', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const prefix = `E2E_TEST_V1310_TASK01_B_${Date.now()}`
  const merchantA = `${prefix}_MERCHANT_A`
  const merchantB = `${prefix}_MERCHANT_B`
  const mobile = testInfo.project.name === 'mobile-chromium'
  const filterNames = Array.from({ length: 12 }, (_, index) => `${prefix}_FILTER_${String(index).padStart(2, '0')}`)

  await authenticate(page)
  await openAccounting(page, mobile)
  try {
    await createFixtures(page, [
      ...filterNames.map((name) => ({ name, merchant_name: merchantA, expires_on: shanghaiDateOffset(30) })),
      { name: `${prefix}_MERCHANT_B_SEED`, merchant_name: merchantB, expires_on: shanghaiDateOffset(30) },
    ])
    await page.reload()
    await search(page, `${prefix}_FILTER`)
    const filteredTarget = row(page, filterNames[11])
    await wheelUntilVisible(page, filteredTarget)
    await filteredTarget.locator('.accounting-resource-summary').click()
    await prepareDetailEditor(filteredTarget, mobile)
    const scrollBeforeRename = await page.evaluate(() => scrollY)
    await activateDetailEditor(filteredTarget, mobile)
    let dialog = page.getByRole('dialog', { name: `编辑资源：${filterNames[11]}` })
    await dialog.getByLabel('资源名称 *').fill(`${prefix}_RENAMED_OUTSIDE_FILTER`)
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(filteredTarget).toHaveCount(0)
    await expect(page.getByRole('searchbox', { name: '搜索服务器资源' })).toHaveValue(`${prefix}_FILTER`)
    await expect(page.locator('.active-query')).toContainText(`${prefix}_FILTER`)
    await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(Math.max(0, scrollBeforeRename - 700))

    await page.getByRole('button', { name: '返回全部资源' }).click()
    await page.getByRole('button', { name: '按商家' }).click()
    const groupAButton = page.locator('.accounting-merchant-groups > section > button').filter({ hasText: merchantA }).first()
    const groupBButton = page.locator('.accounting-merchant-groups > section > button').filter({ hasText: merchantB }).first()
    await groupAButton.click()
    const movingTarget = row(page, filterNames[5])
    await wheelUntilVisible(page, movingTarget)
    await openDetailEditor(movingTarget, mobile)
    dialog = page.getByRole('dialog', { name: `编辑资源：${filterNames[5]}` })
    const merchantInput = dialog.getByLabel('商家', { exact: true })
    await merchantInput.fill(merchantB)
    await dialog.getByRole('option', { name: new RegExp(merchantB) }).click()
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(groupAButton.locator('..')).not.toContainText(filterNames[5])
    await expect(page.getByRole('button', { name: '按商家' })).toHaveClass(/active/)
    await groupBButton.click()
    await expect(row(page, filterNames[5])).toHaveClass(/expanded/)
    await expect(row(page, filterNames[5]).locator('.resource-detail-grid')).toContainText(merchantB)
  } finally {
    await cleanupFixtures(page, prefix)
  }
})

test('keeps the expired page context when an edit moves a bottom resource to overview', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const prefix = `E2E_TEST_V1310_TASK01_C_${Date.now()}`
  const merchant = `${prefix}_MERCHANT`
  const names = Array.from({ length: 14 }, (_, index) => `${prefix}_EXPIRED_${String(index).padStart(2, '0')}`)

  await authenticate(page)
  const mobile = testInfo.project.name === 'mobile-chromium'
  await openAccounting(page, mobile)
  try {
    await createFixtures(page, names.map((name) => ({ name, merchant_name: merchant, expires_on: shanghaiDateOffset(-8) })))
    await page.reload()
    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '过期资源' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '过期资源' }).click()
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await search(page, prefix)
    const target = row(page, names[13])
    await wheelUntilVisible(page, target)
    await target.locator('.accounting-resource-summary').click()
    await prepareDetailEditor(target, mobile)
    const scrollBefore = await page.evaluate(() => scrollY)
    await activateDetailEditor(target, mobile)
    const dialog = page.getByRole('dialog', { name: `编辑资源：${names[13]}` })
    await dialog.getByLabel('到期日期', { exact: true }).fill(shanghaiDateOffset(30))
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await expect(target).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '过期资源' })).toBeVisible()
    await expect(page.getByRole('searchbox', { name: '搜索服务器资源' })).toHaveValue(prefix)
    await expect(page.locator('.accounting-resource-record.expanded')).toHaveCount(0)
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(Math.max(0, scrollBefore - 700))
    if (mobile) await page.locator('.accounting-scope-nav').getByRole('link', { name: '资源总览' }).tap()
    else await page.locator('.sidebar').getByRole('link', { name: '资源总览' }).click()
    await search(page, names[13])
    await expect(row(page, names[13])).toBeVisible()
  } finally {
    await cleanupFixtures(page, prefix)
  }
})
