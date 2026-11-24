import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const passwordFile = process.env.ACCEPTANCE_PASSWORD_FILE
if (!passwordFile) throw new Error('ACCEPTANCE_PASSWORD_FILE is required')
const password = readFileSync(passwordFile, 'utf8').trim()
const screenshots = resolve(process.env.ACCEPTANCE_SCREENSHOT_DIR || '../evidence/screenshots')

test('login, relationship search, graph, CRUD, backup and responsive layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '登录私人线路库' })).toBeVisible()
  await page.getByLabel('用户名').fill('admin')
  await page.locator('.password-input input').fill(password)
  await page.getByRole('button', { name: '安全登录' }).click()
  await expect(page.getByRole('heading', { name: '搜索一次，看清整条线路' })).toBeVisible()

  await page.getByRole('button', { name: '18080', exact: true }).click()
  await expect(page.getByRole('heading', { name: /“18080” 的查询结果/ })).toBeVisible()
  await expect(page.locator('.context-card')).toHaveCount(2)
  await expect(page.locator('.context-title h3').filter({ hasText: '示例入口 A' })).toBeVisible()
  await expect(page.locator('.context-title h3').filter({ hasText: '示例落地 A' })).toBeVisible()

  await page.getByRole('button', { name: '示例交换点 B', exact: true }).click()
  const qixCard = page.locator('.context-card').filter({ has: page.locator('.context-title h3').filter({ hasText: '[DEMO] 示例交换点 B' }) }).first()
  await expect(qixCard).toContainText('示例落地 B')
  await expect(qixCard).toContainText('示例落地 D')
  await qixCard.getByRole('button', { name: '关系图' }).click()
  await expect(page.locator('.graph-drawer')).toBeVisible()
  const canvas = page.locator('.graph-canvas canvas').first()
  await expect(canvas).toBeVisible()
  const canvasBox = await canvas.boundingBox()
  expect(canvasBox?.width).toBeGreaterThan(300)
  expect(canvasBox?.height).toBeGreaterThan(300)
  await page.screenshot({ path: `${screenshots}/desktop-qix-graph.png`, fullPage: true })
  await page.getByRole('button', { name: '关闭关系图' }).click()

  await page.getByRole('button', { name: '示例用户甲', exact: true }).click()
  await expect(page.getByRole('heading', { name: /“示例用户甲” 的查询结果/ })).toBeVisible()
  await expect(page.locator('.context-list')).toContainText('示例交换点 A → 示例出口 A')
  await expect(page.locator('.context-list')).toContainText('示例交换点 B → ExampleCloud → 示例出口 A')

  await page.getByRole('button', { name: '示例出口 A', exact: true }).click()
  await expect(page.getByRole('heading', { name: /“示例出口 A” 的查询结果/ })).toBeVisible()
  await expect(page.locator('.result-area')).toContainText('示例落地 A')
  await expect(page.locator('.result-area')).toContainText('示例落地 B')

  await page.getByRole('link', { name: '数据管理', exact: true }).click()
  await page.locator('.manager-tabs button').filter({ hasText: '使用者' }).first().click()
  await page.locator('.view-header').getByRole('button', { name: '新增使用者' }).click()
  await page.locator('.data-modal input').first().fill('E2E_TEST_UI验收用户')
  await page.getByRole('button', { name: '保存记录' }).click()
  const createdRow = page.locator('.record-row').filter({ hasText: 'E2E_TEST_UI验收用户' })
  await expect(createdRow).toBeVisible()
  await createdRow.getByRole('button', { name: '编辑' }).click()
  await page.locator('.data-modal input').first().fill('E2E_TEST_UI验收用户-已编辑')
  await page.getByRole('button', { name: '保存记录' }).click()
  const editedRow = page.locator('.record-row').filter({ hasText: 'E2E_TEST_UI验收用户-已编辑' })
  await expect(editedRow).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await editedRow.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.record-row').filter({ hasText: 'E2E_TEST_UI验收用户-已编辑' })).toHaveCount(0)

  await page.locator('.manager-tabs button').filter({ hasText: '完整线路' }).click()
  await page.locator('.view-header').getByRole('button', { name: '新增完整线路' }).click()
  const pathSelects = page.locator('.path-finder select')
  const startValue = await pathSelects.nth(0).locator('option').filter({ hasText: '示例入口 A:18002' }).getAttribute('value')
  const endValue = await pathSelects.nth(1).locator('option').filter({ hasText: '示例出口 B出口:443' }).getAttribute('value')
  await pathSelects.nth(0).selectOption(startValue || '')
  await pathSelects.nth(1).selectOption(endValue || '')
  await page.getByRole('button', { name: '查找连续路径' }).click()
  await expect(page.locator('.path-finder > small')).toContainText('找到 1 条候选路径')
  await page.locator('.candidate-paths button').first().click()
  await expect(page.locator('.segment-list > div')).toHaveCount(3)
  await page.getByRole('button', { name: '取消' }).click()

  await page.getByRole('link', { name: '备份恢复', exact: true }).click()
  await page.getByRole('button', { name: '创建服务器快照' }).click()
  await expect(page.locator('.success-notice')).toContainText('已创建')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.mobile-nav a').first().click()
  await expect(page.getByRole('heading', { name: '搜索一次，看清整条线路' })).toBeVisible()
  await expect(page.locator('.stats-grid article').first().locator('strong')).toHaveText('10')
  await expect(page.getByRole('heading', { name: /“示例出口 A” 的查询结果/ })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `${screenshots}/mobile-search.png`, fullPage: true })
})

test('assignment notes are searchable through the real UI and cleaned through the UI', async ({ page }) => {
  const personName = 'E2E_TEST_ASSIGNMENT_NOTE_USER'
  const note = 'E2E_TEST_ASSIGNMENT_NOTE_8472'
  await page.goto('/')
  await page.waitForFunction(() => document.body.innerText.includes('登录私人线路库'))
  await page.getByLabel('用户名').fill('admin')
  await page.locator('.password-input input').fill(password)
  await page.getByRole('button', { name: '安全登录' }).click()
  await expect(page.getByRole('heading', { name: '搜索一次，看清整条线路' })).toBeVisible()

  try {
    await page.getByRole('link', { name: '数据管理', exact: true }).click()
    await expect(page.locator('.loading-state')).toBeHidden()
    await page.getByRole('button', { name: /^使用者\s*\d+$/ }).click()
    await expect(page.getByRole('heading', { name: '使用者管理' })).toBeVisible()
    const stalePersonRow = page.locator('.record-row').filter({ hasText: personName })
    if (await stalePersonRow.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await stalePersonRow.getByRole('button', { name: '删除' }).click()
      await expect(stalePersonRow).toHaveCount(0)
    }
    await page.locator('.view-header').getByRole('button', { name: '新增使用者' }).click()
    await page.locator('.data-modal input').first().fill(personName)
    await page.getByRole('button', { name: '保存记录' }).click()
    await expect(page.locator('.record-row').filter({ hasText: personName })).toBeVisible()

    await page.locator('.manager-tabs button').filter({ hasText: '使用者分配' }).click()
    await page.locator('.view-header').getByRole('button', { name: '新增使用者分配' }).click()
    await page.getByLabel('使用者 *').selectOption({ label: personName })
    const endpointSelect = page.getByLabel('具体 Endpoint *')
    const endpointValue = await endpointSelect.locator('option').filter({ hasText: '示例落地 A:18080' }).getAttribute('value')
    await endpointSelect.selectOption(endpointValue || '')
    await page.getByLabel('备注').fill(note)
    await page.getByRole('button', { name: '检查关系' }).click()
    await expect(page.locator('.relation-review')).toContainText(personName)
    await expect(page.locator('.relation-review')).toContainText('示例落地 A:18080')
    await page.getByRole('button', { name: '确认并保存' }).click()
    await expect(page.locator('.record-row').filter({ hasText: note })).toBeVisible()

    await page.getByRole('link', { name: '关系搜索' }).click()
    await page.getByRole('searchbox', { name: '关系搜索' }).fill(note)
    await page.getByRole('button', { name: '查询关系' }).click()
    await expect(page.getByRole('heading', { name: new RegExp(note) })).toBeVisible()
    await expect(page.locator('.match-strip')).toContainText('分配备注')
    await expect(page.locator('.result-area')).toContainText(personName)
    await expect(page.locator('.result-area')).toContainText('示例落地 A:18080')
    await page.screenshot({ path: `${screenshots}/assignment-note-search.png`, fullPage: true })
  } finally {
    await page.getByRole('link', { name: '数据管理', exact: true }).click().catch(() => {})
    await expect(page.locator('.loading-state')).toBeHidden().catch(() => {})
    await page.locator('.manager-tabs button').filter({ hasText: '使用者分配' }).click().catch(() => {})
    const assignmentRow = page.locator('.record-row').filter({ hasText: note })
    if (await assignmentRow.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await assignmentRow.getByRole('button', { name: '删除' }).click()
      await expect(assignmentRow).toHaveCount(0)
    }
    await page.getByRole('button', { name: /^使用者\s*\d+$/ }).click()
    await expect(page.getByRole('heading', { name: '使用者管理' })).toBeVisible()
    const personRow = page.locator('.record-row').filter({ hasText: personName })
    if (await personRow.count()) {
      page.once('dialog', (dialog) => dialog.accept())
      await personRow.getByRole('button', { name: '删除' }).click()
      await expect(personRow).toHaveCount(0)
    }
  }
})
