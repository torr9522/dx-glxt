import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const evidenceDir = process.env.DX_GLXT_EVIDENCE_DIR || '../evidence/v124-task02'
mkdirSync(evidenceDir, { recursive: true })

async function authenticate(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => /创建首位管理员|登录私人线路库|线路总览/.test(document.body.innerText))
  if (await page.getByRole('heading', { name: '创建首位管理员' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '创建并进入' }).click()
  } else if (await page.getByRole('heading', { name: '登录私人线路库' }).isVisible().catch(() => false)) {
    await page.getByLabel('用户名').fill('e2e_admin')
    await page.locator('input[type="password"]').fill('E2E-only-password-8472')
    await page.getByRole('button', { name: '安全登录' }).click()
  }
  await expect(page.getByRole('heading', { name: '线路总览' })).toBeVisible()
}

async function openLibrary(page: Page) {
  await page.locator('a[href="/manage"]:visible').click()
  await expect(page.getByRole('heading', { name: '手工建立真实关系' })).toBeVisible()
  await page.getByRole('button', { name: /IP 识别库/ }).click()
  await expect(page.getByRole('heading', { name: 'IP 识别库管理' })).toBeVisible()
}

async function createIdentity(page: Page, ip: string, name: string) {
  await page.getByRole('button', { name: '新增IP 识别库' }).click()
  const dialog = page.locator('.data-modal')
  await dialog.getByLabel('IP 地址 *').fill(ip)
  await dialog.getByLabel('服务器名称 *').fill(name)
  await dialog.getByRole('button', { name: '保存记录' }).click()
  await expect(dialog).toBeHidden()
}

function rowFor(page: Page, ip: string): Locator {
  return page.locator('.record-row').filter({ hasText: ip })
}

test.describe('v1.2.4 task 02 IP identity library', () => {
  test('manages unique IP mappings without touching route assets', async ({ page }, testInfo) => {
    test.setTimeout(90_000)
    await authenticate(page)
    await openLibrary(page)

    const suffix = testInfo.project.name === 'desktop-chromium' ? 230 : 231
    const initialIp = `192.0.2.${suffix}`
    const editedIp = `198.51.100.${suffix}`
    const siblingIp = `203.0.113.${suffix}`
    const testIps = [initialIp, editedIp, siblingIp]

    for (const ip of testIps) {
      const existing = rowFor(page, ip)
      if (await existing.count()) {
        page.once('dialog', (dialog) => dialog.accept())
        await existing.first().getByRole('button', { name: '删除' }).click()
      }
    }

    await createIdentity(page, initialIp, 'E2E_TEST 共享服务器')
    await expect(rowFor(page, initialIp)).toContainText('E2E_TEST 共享服务器')

    await page.getByRole('button', { name: '新增IP 识别库' }).click()
    let dialog = page.locator('.data-modal')
    await dialog.getByLabel('IP 地址 *').fill(initialIp)
    await dialog.getByLabel('服务器名称 *').fill('E2E_TEST 冲突名称')
    await dialog.getByRole('button', { name: '保存记录' }).click()
    await expect(dialog.getByText('该 IP 已存在，请编辑原记录')).toBeVisible()
    await dialog.getByRole('button', { name: '取消' }).click()

    await createIdentity(page, siblingIp, 'E2E_TEST 共享服务器')
    await expect(page.locator('.record-row').filter({ hasText: 'E2E_TEST 共享服务器' })).toHaveCount(2)

    await rowFor(page, initialIp).getByRole('button', { name: '编辑' }).click()
    dialog = page.locator('.data-modal')
    await expect(dialog.getByLabel('IP 地址 *')).toHaveValue(initialIp)
    await dialog.getByLabel('IP 地址 *').fill(editedIp)
    await dialog.getByLabel('服务器名称 *').fill('E2E_TEST 已编辑服务器')
    await dialog.getByRole('button', { name: '保存记录' }).click()
    await expect(rowFor(page, initialIp)).toHaveCount(0)
    await expect(rowFor(page, editedIp)).toContainText('E2E_TEST 已编辑服务器')

    await page.reload()
    await expect(page.getByRole('heading', { name: 'IP 识别库管理' })).toBeVisible()
    await expect(rowFor(page, editedIp)).toContainText('E2E_TEST 已编辑服务器')
    await expect(rowFor(page, siblingIp)).toContainText('E2E_TEST 共享服务器')
    await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-ip-identity-library.png`, fullPage: true })

    for (const ip of [editedIp, siblingIp]) {
      page.once('dialog', (confirmation) => confirmation.accept())
      await rowFor(page, ip).getByRole('button', { name: '删除' }).click()
      await expect(rowFor(page, ip)).toHaveCount(0)
    }
  })
})
