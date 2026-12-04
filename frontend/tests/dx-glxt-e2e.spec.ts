import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence'
const username = process.env.DX_GLXT_TEST_USERNAME || 'e2e_admin'
const password = process.env.DX_GLXT_TEST_PASSWORD_FILE
  ? readFileSync(process.env.DX_GLXT_TEST_PASSWORD_FILE, 'utf8').trim()
  : 'E2E-only-password-8472'

async function authenticate(page: Page) {
  await page.goto('/')
  await expect(page.locator('body')).toContainText(/DX-GLXT|正在打开/)
  await page.waitForFunction(() => {
    const text = document.body.innerText
    return text.includes('创建首位管理员') || text.includes('登录私人线路库') || text.includes('线路总览')
  })
  const setup = page.getByRole('heading', { name: '创建首位管理员' })
  if (await setup.isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('checkbox', { name: /载入明确标记为 DEMO/ }).check()
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill(username)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function search(page: Page, query: string) {
  const input = page.getByRole('searchbox', { name: '搜索业务线路' })
  await input.fill(query)
  await page.getByRole('search').getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.locator('.active-query')).toContainText(query)
}

test.describe.serial('DX-GLXT real UI regression', () => {
  test('desktop search, history, graph, management and wizard', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only workflow')
    await authenticate(page)

    for (const query of ['18080', '示例交换点 B', '示例用户甲', '示例出口 A', '180', '不存在的关键词', '18080']) {
      await search(page, query)
      if (query === '示例用户甲') {
        const results = page.locator('.business-route-record')
        await expect(results).toHaveCount(2)
        await expect(results.filter({ hasText: '示例交换点 A' })).toHaveCount(1)
        await expect(results.filter({ hasText: '示例交换点 B' })).toHaveCount(1)
      }
    }
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('18080')
    await expect(page.locator('.business-route-record')).toHaveCount(2)
    await page.screenshot({ path: `${evidenceDir}/desktop-search-18080.png`, fullPage: true })

    await page.getByRole('link', { name: '数据管理' }).click()
    await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
    await page.goBack()
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('18080')
    await page.goForward()
    await expect(page).toHaveURL(/\/manage/)
    await page.getByRole('link', { name: '线路总览' }).click()
    await search(page, '18080')
    await page.reload()
    await expect(page.locator('.active-query')).toContainText('18080')

    await search(page, '示例交换点 B')
    const graphRoute = page.locator('.business-route-record').filter({ hasText: '[DEMO] 示例交换点 B' }).first()
    await graphRoute.locator('.route-summary-row').click()
    await graphRoute.getByRole('button', { name: '关系图' }).click()
    await expect(page.getByRole('img', { name: '端口关系图' })).toBeVisible()
    for (const name of ['适配全部节点', '回到当前焦点', '放大', '缩小', '重置视图']) await page.getByRole('button', { name }).click()
    const canvas = page.getByRole('img', { name: '端口关系图' })
    const box = await canvas.boundingBox()
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('.route-graph-inspector')).toBeVisible()
    await page.screenshot({ path: `${evidenceDir}/desktop-graph.png`, fullPage: false })
    await page.getByRole('button', { name: '关闭关系图' }).click()
    await expect(page.locator('.active-query')).toContainText('示例交换点 B')

    await page.getByRole('link', { name: '数据管理' }).click()
    await expect(page.locator('.loading-state')).toBeHidden()
    await page.getByRole('button', { name: /转发关系/ }).first().click()
    await page.getByRole('button', { name: '新增转发关系' }).click()
    await expect(page.locator('select').filter({ has: page.locator('option', { hasText: '请选择上游 Endpoint' }) })).toHaveValue('')
    await expect(page.locator('select').filter({ has: page.locator('option', { hasText: '请选择下游 Endpoint' }) })).toHaveValue('')
    await page.getByRole('button', { name: '取消' }).click()
    await page.getByRole('button', { name: '使用者分配' }).click()
    await page.getByRole('button', { name: '新增使用者分配' }).click()
    await expect(page.locator('select').filter({ has: page.locator('option', { hasText: '请选择使用者' }) })).toHaveValue('')
    await page.getByRole('button', { name: '取消' }).click()

    await page.getByRole('link', { name: '线路总览' }).click()
    await page.getByRole('button', { name: '新建线路' }).click()
    const chooser = page.getByRole('dialog', { name: '选择新建线路方式' })
    await chooser.getByRole('button', { name: /表单创建/ }).click()
    const editor = page.getByRole('dialog', { name: '表单创建线路' })
    await editor.getByLabel('线路名称 *').fill('E2E_TEST_BROWSER_PREVIEW')
    await expect(editor.getByLabel('线路名称 *')).toHaveValue('E2E_TEST_BROWSER_PREVIEW')
    await editor.getByRole('button', { name: '取消' }).click()
    await page.screenshot({ path: `${evidenceDir}/desktop-management.png`, fullPage: true })
  })

  test('mobile search, graph touch controls and discoverable management tabs', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only workflow')
    await authenticate(page)
    await search(page, '示例交换点 B')
    const graphRoute = page.locator('.business-route-record').filter({ hasText: '[DEMO] 示例交换点 B' }).first()
    await graphRoute.locator('.route-summary-row').tap()
    await graphRoute.getByRole('button', { name: '关系图' }).tap()
    const canvas = page.getByRole('img', { name: '端口关系图' })
    await expect(canvas).toBeVisible()
    await page.getByRole('button', { name: '放大' }).tap()
    await page.getByRole('button', { name: '回到当前焦点' }).tap()
    await page.getByRole('button', { name: '适配全部节点' }).tap()
    await page.screenshot({ path: `${evidenceDir}/mobile-graph.png`, fullPage: false })
    await page.getByRole('button', { name: '关闭关系图' }).tap()
    await page.getByRole('link', { name: '数据' }).tap()
    await expect(page.locator('.manager-tabs button')).toHaveCount(8)
    await expect(page.getByRole('button', { name: /使用者分配/ })).toBeVisible()
    await expect(page.locator('.loading-state')).toBeHidden()
    await page.screenshot({ path: `${evidenceDir}/mobile-management.png`, fullPage: true })
  })
})
