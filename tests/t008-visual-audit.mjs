import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'patchright'
import { startMockAiServer } from './helpers/t008-ai-mock.mjs'

const out = fileURLToPath(new URL('../liran_docs/evidence/T008-ui/', import.meta.url))
const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-visual-'))
const mock = await startMockAiServer()
const env = { ...process.env, VITE_DEV_SERVER_URL: '', KAIDA_E2E_USERDATA: userData }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: ['.'], env })
const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')
await page.setViewportSize({ width: 1440, height: 900 })
await page.getByText('设置', { exact: true }).first().click()
await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
await page.waitForTimeout(500)
await page.screenshot({ path: join(out, 'settings-default.png') })

await page.locator('#provider-custom').click()
await page.locator('#custom-base-url').fill(`${mock.origin}/v1`)
await page.locator('#custom-api-key').fill(mock.apiKey)
await page.locator('#fetch-models-btn').click()
await page.getByRole('heading', { name: '获取模型' }).waitFor()
await page.getByText('mock-gamma', { exact: true }).waitFor()
await page.waitForTimeout(400)
await page.screenshot({ path: join(out, 'models-dialog.png') })
const dialog = page.getByRole('heading', { name: '获取模型' }).locator('xpath=ancestor::section[1]')
for (const m of ['mock-gamma', 'mock-beta']) {
  await dialog.locator('label').filter({ hasText: m }).locator('input[type="checkbox"]').check()
}
await page.locator('#confirm-models-btn').click()
await page.waitForTimeout(200)
await page.locator('#save-btn').click()
await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'settings-saved-toast.png') })

await page.setViewportSize({ width: 900, height: 700 })
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'settings-narrow.png') })

await page.getByRole('button', { name: /未完成|注意/ }).count().catch(() => 0)
await page.evaluate(() => window.scrollTo(0, 0))
await page.setViewportSize({ width: 1440, height: 900 })
// trigger an error notification: clear base url and save
await page.locator('#custom-base-url').fill('')
await page.locator('#save-btn').click()
await page.getByText('请填写自定义 API 地址', { exact: true }).first().waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'notification-error.png') })
console.log('shots ok')
await app.close()
await mock.close()
