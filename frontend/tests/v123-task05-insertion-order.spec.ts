import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v123-task05'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function routeNames(page: Page) {
  return page.locator('.business-route-record .route-summary-row .route-name-cell strong').allTextContents()
}

async function createRoute(page: Page, name: string, nodeName: string) {
  await page.getByRole('button', { name: '新建线路' }).click()
  await page.getByRole('dialog', { name: '选择新建线路方式' }).getByRole('button', { name: /表单创建/ }).click()
  const editor = page.getByRole('dialog', { name: '表单创建线路' })
  await editor.getByLabel('线路名称 *').fill(name)
  await editor.locator('.route-step-editor .step-editor-card').first().getByLabel('名称 *').fill(nodeName)
  await editor.getByRole('button', { name: '预览线路' }).click()
  await editor.getByRole('button', { name: '确认创建线路' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: name })).toBeVisible()
}

async function openEditor(page: Page, name: string) {
  const record = page.locator('.business-route-record').filter({ hasText: name }).first()
  if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
  await record.getByRole('button', { name: '编辑', exact: true }).click()
  const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
  await expect(editor).toBeVisible()
  return editor
}

async function deleteRoute(page: Page, name: string) {
  const record = page.locator('.business-route-record').filter({ hasText: name }).first()
  if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
  page.once('dialog', (dialog) => dialog.accept())
  await record.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.business-route-record').filter({ hasText: name })).toHaveCount(0)
}

test.describe('v1.2.3 task 05 persistent insertion order', () => {
  let cleanupToken: string | null = null

  test.afterEach(async ({ page }) => {
    if (!cleanupToken) return
    await authenticate(page)
    await page.evaluate(async (token) => {
      const auth = await fetch('/api/auth/status', { credentials: 'same-origin' }).then((response) => response.json())
      const routes = await fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json())
      for (const route of routes.filter((item: { name: string }) => item.name.includes(token))) {
        const response = await fetch(`/api/business-routes/${route.id}`, {
          method: 'DELETE', credentials: 'same-origin', headers: { 'X-CSRF-Token': auth.csrf_token },
        })
        if (!response.ok && response.status !== 404) throw new Error(`route cleanup failed: ${response.status}`)
      }
    }, cleanupToken)
    cleanupToken = null
  })

  test('keeps one order through create, update, search, filter, person view, reload, and login', async ({ page }, testInfo) => {
    test.setTimeout(90_000)
    await authenticate(page)
    const leftovers = page.locator('.business-route-record').filter({ hasText: 'E2E_TEST TASK05' })
    while (await leftovers.count()) {
      const count = await leftovers.count()
      const record = leftovers.first()
      if (!(await record.getAttribute('class'))?.includes('expanded')) await record.locator('.route-summary-row').click()
      page.once('dialog', (dialog) => dialog.accept())
      await record.getByRole('button', { name: '删除' }).click()
      await expect(leftovers).toHaveCount(count - 1)
    }
    const suffix = `${testInfo.project.name}-${Date.now()}`
    const searchToken = `TASK05-${suffix}`
    cleanupToken = searchToken
    const names = [
      `E2E_TEST ${searchToken} A`,
      `E2E_TEST ${searchToken} B`,
      `E2E_TEST ${searchToken} C`,
    ]
    for (const name of names) {
      if (await page.locator('.business-route-record').filter({ hasText: name }).isVisible().catch(() => false)) {
        await deleteRoute(page, name)
      }
    }

    await expect(page.locator('.route-filter-controls option', { hasText: '最近更新' })).toHaveCount(0)
    await expect(page.locator('.route-filter-controls option', { hasText: '名称排序' })).toHaveCount(0)
    await expect(page.locator('.route-filter-controls option', { hasText: '到期时间' })).toHaveCount(0)
    const baselineCount = await page.evaluate(async () => {
      const response = await fetch('/api/business-routes', { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`Failed to load route baseline: ${response.status}`)
      return (await response.json()).length
    })
    await expect(page.locator('.business-route-record')).toHaveCount(baselineCount)
    const before = await routeNames(page)
    await createRoute(page, names[0], 'E2E_TEST ORDER NODE A')
    await createRoute(page, names[1], 'E2E_TEST ORDER NODE B')
    await createRoute(page, names[2], 'E2E_TEST ORDER NODE C')
    expect((await routeNames(page)).slice(-3)).toEqual(names)

    const editedA = `${names[0]} EDITED`
    let editor = await openEditor(page, names[0])
    await editor.getByLabel('线路名称 *').fill(editedA)
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(page.locator('.business-route-record').filter({ hasText: editedA })).toBeVisible()
    expect((await routeNames(page)).slice(-3)).toEqual([editedA, names[1], names[2]])

    editor = await openEditor(page, names[1])
    await editor.getByLabel('状态').selectOption('standby')
    await editor.locator('.route-step-editor .step-editor-card').first().getByLabel('IP / 地址').fill('192.0.2.52')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(editor).toHaveCount(0)
    expect((await routeNames(page)).slice(-3)).toEqual([editedA, names[1], names[2]])

    editor = await openEditor(page, names[2])
    await editor.getByLabel('线路备注').fill('E2E_TEST TASK05 LAST NOTE')
    await editor.getByRole('button', { name: '保存线路' }).click()
    await expect(editor).toHaveCount(0)
    expect((await routeNames(page)).slice(-3)).toEqual([editedA, names[1], names[2]])

    await page.getByRole('search').getByLabel('搜索业务线路').fill(searchToken)
    await page.getByRole('search').getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.business-route-record')).toHaveCount(3)
    expect(await routeNames(page)).toEqual([editedA, names[1], names[2]])
    await page.getByRole('button', { name: '清空搜索' }).click()

    await page.locator('.route-filter-controls select').selectOption('active')
    const activeNames = await routeNames(page)
    expect(activeNames.indexOf(editedA)).toBeLessThan(activeNames.indexOf(names[2]))
    expect(activeNames).not.toContain(names[1])
    await page.locator('.route-filter-controls select').selectOption('all')

    const expectedGroups: string[] = []
    for (const peopleText of await page.locator('.business-route-record .route-people-cell').allTextContents()) {
      const people = peopleText === '未分配' ? ['未分配使用者'] : peopleText.split('、')
      for (const person of people) if (!expectedGroups.includes(person)) expectedGroups.push(person)
    }
    await page.getByRole('button', { name: '按使用者' }).click()
    await expect(page.locator('.person-route-group')).toHaveCount(expectedGroups.length)
    expect(await page.locator('.person-route-group h2').allTextContents()).toEqual(expectedGroups)
    await page.getByRole('button', { name: '按线路' }).click()

    await deleteRoute(page, names[1])
    expect((await routeNames(page)).slice(-2)).toEqual([editedA, names[2]])
    await page.reload()
    await expect(page.locator('.business-route-record')).toHaveCount(before.length + 2)
    expect((await routeNames(page)).slice(-2)).toEqual([editedA, names[2]])
    const viewport = page.viewportSize()
    if (testInfo.project.name === 'mobile-chromium') await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: '退出登录' }).click()
    if (viewport) await page.setViewportSize(viewport)
    await authenticate(page)
    await expect(page.locator('.business-route-record')).toHaveCount(before.length + 2)
    expect((await routeNames(page)).slice(-2)).toEqual([editedA, names[2]])
    expect((await routeNames(page)).slice(0, before.length)).toEqual(before)
    await page.screenshot({ path: `${evidenceDir}/${suffix}-persistent-insertion-order.png`, fullPage: true })

    await deleteRoute(page, editedA)
    await deleteRoute(page, names[2])
  })
})
