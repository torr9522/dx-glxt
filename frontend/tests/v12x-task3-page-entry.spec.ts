import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v12x-task3'
const username = process.env.DX_GLXT_TEST_USERNAME || 'e2e_admin'
const password = process.env.DX_GLXT_TEST_PASSWORD_FILE
  ? readFileSync(process.env.DX_GLXT_TEST_PASSWORD_FILE, 'utf8').trim()
  : 'E2E-only-password-8472'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

test.describe('v1.2.x task 3 page entry map', () => {
  test('desktop traverses every page and compatibility redirect', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only')
    await authenticate(page)

    await page.getByRole('link', { name: '数据管理' }).click()
    await expect(page).toHaveURL(/\/manage/)
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    await expect(page.getByRole('button', { name: '建立线路' })).toHaveCount(0)
    const categories = ['面板', '服务器', 'IP 识别库', '端口', '转发关系', '完整线路', '使用者', '使用者分配']
    const categoryButtons = page.locator('.manager-tabs button')
    await expect(categoryButtons).toHaveCount(categories.length)
    for (const [index, category] of categories.entries()) {
      await categoryButtons.nth(index).click()
      await expect(page.locator('.records-panel h2')).toContainText(`${category}管理`)
    }
    await page.locator('.records-panel').getByRole('button', { name: '新增', exact: true }).click()
    await expect(page.getByRole('heading', { name: '新增使用者分配' })).toBeVisible()
    await page.getByRole('button', { name: '关闭' }).click()
    await expect(page.getByRole('heading', { name: '新增使用者分配' })).toHaveCount(0)
    await page.screenshot({ path: `${evidenceDir}/task3-desktop-data-management.png`, fullPage: true })

    await page.getByRole('link', { name: '备份恢复' }).click()
    await expect(page).toHaveURL(/\/backup$/)
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    await page.getByRole('link', { name: '线路总览' }).click()
    await expect(page).toHaveURL(/\/routes$/)

    await page.goto('/search?q=示例交换点 B')
    await expect(page).toHaveURL(/\/routes\?/)
    expect(new URL(page.url()).searchParams.get('q')).toBe('示例交换点 B')
    await expect(page.locator('.active-query')).toContainText('示例交换点 B')
    await page.goto('/source-unknown-page')
    await expect(page).toHaveURL(/\/routes$/)
    await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
  })

  test('mobile navigation exposes all four current pages', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only')
    await authenticate(page)
    await page.locator('.mobile-nav').getByRole('link', { name: '数据' }).tap()
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    await expect(page.getByRole('button', { name: '建立线路' })).toHaveCount(0)
    await page.locator('.mobile-nav').getByRole('link', { name: '记账' }).tap()
    await expect(page.getByRole('heading', { name: '记账总览' })).toBeVisible()
    await page.locator('.mobile-nav').getByRole('link', { name: '备份' }).tap()
    await expect(page.getByRole('heading', { name: '备份恢复', exact: true })).toBeVisible()
    await page.locator('.mobile-nav').getByRole('link', { name: '线路' }).tap()
    await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${evidenceDir}/task3-mobile-route-entry.png`, fullPage: true })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
