import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const username = process.env.DX_GLXT_TEST_USERNAME || 'e2e_admin'
const password = process.env.DX_GLXT_TEST_PASSWORD_FILE
  ? readFileSync(process.env.DX_GLXT_TEST_PASSWORD_FILE, 'utf8').trim()
  : 'E2E-only-password-8472'
const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v12x-task1'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByText('载入明确标记为 DEMO').click()
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

test.describe('v1.2.x task 1 home state and readability', () => {
  test('desktop clean root, explicit URL search and history', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)
    await page.evaluate(() => sessionStorage.setItem('dx-glxt:last-route-query', JSON.stringify({ q: '18080' })))
    await page.goto('/manage')
    await page.goto('/')
    await expect(page).toHaveURL(/\/routes$/)
    await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue('')
    await expect(page.locator('.active-query')).toHaveCount(0)
    await expect(page.locator('.business-route-record')).toHaveCount(6)

    await page.goto('/routes?q=18080')
    await expect(page.locator('.active-query')).toContainText('18080')
    await page.reload()
    await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue('18080')
    await page.getByRole('searchbox', { name: '搜索业务线路' }).fill('示例交换点 B')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('示例交换点 B')
    await page.goBack()
    await expect(page).toHaveURL(/q=18080/)
    await page.goForward()
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('示例交换点 B')
    await page.getByRole('button', { name: '清空搜索' }).click()
    await expect(page).toHaveURL(/\/routes$/)
    await expect(page.locator('.active-query')).toHaveCount(0)

    const sizes = await page.evaluate(() => ({
      heading: parseFloat(getComputedStyle(document.querySelector('.view-header h1')!).fontSize),
      table: parseFloat(getComputedStyle(document.querySelector('.route-table-head')!).fontSize),
      name: parseFloat(getComputedStyle(document.querySelector('.route-name-cell strong')!).fontSize),
      path: parseFloat(getComputedStyle(document.querySelector('.route-path-cell')!).fontSize),
      data: parseFloat(getComputedStyle(document.querySelector('.route-people-cell')!).fontSize),
      status: parseFloat(getComputedStyle(document.querySelector('.route-status')!).fontSize),
    }))
    expect(sizes.heading).toBeGreaterThanOrEqual(24)
    expect(sizes.table).toBeGreaterThanOrEqual(12)
    expect(sizes.name).toBeGreaterThanOrEqual(15)
    expect(sizes.path).toBeGreaterThanOrEqual(14)
    expect(sizes.data).toBeGreaterThanOrEqual(14)
    expect(sizes.status).toBeGreaterThanOrEqual(12)
    await page.screenshot({ path: `${evidenceDir}/task1-desktop-home.png`, fullPage: true })
  })

  test('mobile clean root remains readable without overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only')
    await authenticate(page)
    await page.evaluate(() => sessionStorage.setItem('dx-glxt:last-route-query', JSON.stringify({ q: '18080' })))
    await page.goto('/')
    await expect(page).toHaveURL(/\/routes$/)
    await expect(page.getByRole('searchbox', { name: '搜索业务线路' })).toHaveValue('')
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      name: parseFloat(getComputedStyle(document.querySelector('.route-name-cell strong')!).fontSize),
      path: parseFloat(getComputedStyle(document.querySelector('.route-path-cell')!).fontSize),
      search: parseFloat(getComputedStyle(document.querySelector('.route-searchbar input')!).fontSize),
    }))
    expect(metrics.overflow).toBeLessThanOrEqual(1)
    expect(metrics.name).toBeGreaterThanOrEqual(15)
    expect(metrics.path).toBeGreaterThanOrEqual(14)
    expect(metrics.search).toBeGreaterThanOrEqual(14)
    await page.screenshot({ path: `${evidenceDir}/task1-mobile-home.png`, fullPage: true })
  })
})
