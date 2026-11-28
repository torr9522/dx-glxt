import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v123-task01'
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
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

test.describe('v1.2.3 task 01 whole route editor modal', () => {
  test('keeps the graph mounted beneath an independent editor dialog', async ({ page }) => {
    await authenticate(page)
    const record = page.locator('.business-route-record').first()
    await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '关系图' }).click()
    const graph = page.getByRole('dialog', { name: /关系图/ })
    await expect(graph).toBeVisible()
    const canvas = graph.getByRole('img', { name: '端口关系图' })
    const before = await canvas.evaluate((element) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: { zoom: () => number; pan: () => { x: number; y: number } } } })._cyreg?.cy
      return cy ? { zoom: cy.zoom(), pan: cy.pan() } : null
    })

    await graph.getByRole('button', { name: '编辑整条线路' }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(editor).toBeVisible()
    await expect(graph).toBeVisible()
    await expect(record.locator('.business-editor')).toHaveCount(0)
    await expect(editor.locator('.business-editor')).toBeVisible()
    await page.screenshot({ path: `${evidenceDir}/${test.info().project.name}-nested-editor.png`, fullPage: false })

    await editor.getByRole('button', { name: '关闭完整线路编辑器' }).click()
    await expect(editor).toHaveCount(0)
    await expect(graph).toBeVisible()
    const after = await canvas.evaluate((element) => {
      const cy = (element as HTMLElement & { _cyreg?: { cy?: { zoom: () => number; pan: () => { x: number; y: number } } } })._cyreg?.cy
      return cy ? { zoom: cy.zoom(), pan: cy.pan() } : null
    })
    expect(after).toEqual(before)

    await graph.getByRole('button', { name: '关闭关系图' }).click()
    await expect(graph).toHaveCount(0)
    await expect(record).toHaveClass(/expanded/)
  })

  test('opens the expanded-row edit action in the same independent dialog', async ({ page }) => {
    await authenticate(page)
    const record = page.locator('.business-route-record').first()
    await record.locator('.route-summary-row').click()
    await record.getByRole('button', { name: '编辑', exact: true }).click()
    const editor = page.getByRole('dialog', { name: /编辑完整线路/ })
    await expect(editor).toBeVisible()
    await expect(record.locator('.business-editor')).toHaveCount(0)
    await editor.getByRole('button', { name: '取消' }).click()
    await expect(editor).toHaveCount(0)
    await expect(record).toHaveClass(/expanded/)
  })
})
