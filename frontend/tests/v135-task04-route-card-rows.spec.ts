import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v135-task04-route-card-rows'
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
    const username = process.env.DX_GLXT_USERNAME || 'e2e_admin'
    const password = process.env.DX_GLXT_PASSWORD_FILE
      ? readFileSync(process.env.DX_GLXT_PASSWORD_FILE, 'utf8').trim()
      : 'E2E-only-password-8472'
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
  await expect(page.locator('.business-route-record').first()).toBeVisible()
}

async function apiProjection(page: Page) {
  return page.evaluate(async () => {
    const routes = await fetch('/api/business-routes', { credentials: 'same-origin' }).then((response) => response.json())
    const statuses: Record<string, string> = { active: '使用中', standby: '备用', inactive: '停用' }
    return routes.map((route: {
      name: string
      path_summary: string
      split_outputs: Array<{ label: string }>
      people: Array<{ name: string }>
      expires_on: string | null
      status: string
    }) => [
      route.name,
      route.path_summary || '尚未记录完整链路',
      route.split_outputs.map((output) => output.label).filter(Boolean).join('、') || '未记录',
      route.people.map((person) => person.name).join('、') || '未分配',
      route.expires_on || '未记录',
      statuses[route.status],
    ])
  })
}

async function domProjection(page: Page) {
  return page.locator('.business-route-record .route-summary-row').evaluateAll((rows) => rows.map((row) => {
    const cells = Array.from(row.children) as HTMLElement[]
    return [
      cells[0].querySelector('strong')?.textContent?.trim() || '',
      cells[1].textContent?.trim() || '',
      cells[2].textContent?.trim() || '',
      cells[3].textContent?.trim() || '',
      cells[4].textContent?.trim() || '',
      cells[5].textContent?.trim() || '',
    ]
  }))
}

test.describe('v1.3.5 task 04 route overview card rows', () => {
  test('changes only row framing while preserving route content and interactions', async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile-chromium'
    await authenticate(page)
    const expected = await apiProjection(page)
    expect(await domProjection(page)).toEqual(expected)

    const list = page.locator('.business-route-list').first()
    const records = list.locator(':scope > .business-route-record')
    await expect(records).toHaveCount(expected.length)
    const styles = await list.evaluate((element) => {
      const listStyle = getComputedStyle(element)
      const first = element.querySelector('.business-route-record') as HTMLElement
      const recordStyle = getComputedStyle(first)
      return {
        display: listStyle.display,
        gap: listStyle.rowGap,
        listBackground: listStyle.backgroundColor,
        listBorder: listStyle.borderTopWidth,
        recordBackground: recordStyle.backgroundColor,
        recordBorder: recordStyle.borderTopWidth,
        radius: recordStyle.borderRadius,
      }
    })
    expect(styles).toEqual({
      display: 'grid', gap: '8px', listBackground: 'rgba(0, 0, 0, 0)', listBorder: '0px',
      recordBackground: 'rgb(255, 255, 255)', recordBorder: '1px', radius: '8px',
    })
    if (expected.length > 1) {
      const firstBox = await records.nth(0).boundingBox()
      const secondBox = await records.nth(1).boundingBox()
      expect(firstBox).not.toBeNull()
      expect(secondBox).not.toBeNull()
      expect(Math.round(secondBox!.y - (firstBox!.y + firstBox!.height))).toBe(8)
    }

    const first = records.first()
    const firstName = expected[0][0]
    await first.locator('.route-summary-row').click()
    await expect(first).toHaveClass(/expanded/)
    await expect(first.getByText('完整线路', { exact: true })).toBeVisible()
    expect(await domProjection(page)).toEqual(expected)
    await first.getByRole('button', { name: '编辑', exact: true }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(editor.getByLabel('线路名称 *')).toHaveValue(firstName)
    await editor.getByRole('button', { name: '取消' }).click()
    await expect(editor).toBeHidden()

    const search = page.getByRole('searchbox', { name: '搜索业务线路' })
    await search.fill(firstName)
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.locator('.business-route-record')).toHaveCount(1)
    await expect(page.locator('.business-route-record')).toContainText(firstName)
    await page.getByRole('button', { name: '返回全部线路' }).click()
    await expect(page.locator('.business-route-record')).toHaveCount(expected.length)

    await page.locator('.route-filter-controls select').selectOption('active')
    const activeCount = expected.filter((row) => row[5] === '使用中').length
    await expect(page.locator('.business-route-record')).toHaveCount(activeCount)
    await page.locator('.route-filter-controls select').selectOption('all')
    await page.getByRole('button', { name: '按使用者' }).click()
    await expect(page.locator('.person-route-group').first()).toBeVisible()
    await expect(page.locator('.person-route-group .business-route-record').first()).toBeVisible()
    await page.getByRole('button', { name: '按线路' }).click()
    expect(await domProjection(page)).toEqual(expected)

    if (!mobile) {
      const headerCells = page.locator('.route-table-head > span')
      const rowCells = records.first().locator('.route-summary-row > span')
      await expect(headerCells).toHaveCount(6)
      for (let index = 0; index < 6; index += 1) {
        const headerBox = await headerCells.nth(index).boundingBox()
        const rowBox = await rowCells.nth(index).boundingBox()
        expect(headerBox).not.toBeNull()
        expect(rowBox).not.toBeNull()
        expect(Math.abs(headerBox!.x - rowBox!.x)).toBeLessThanOrEqual(1)
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({
      path: `${evidenceDir}/${testInfo.project.name}-route-card-rows.png`, fullPage: true,
    })
  })
})
