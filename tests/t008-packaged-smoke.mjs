import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'patchright'
import { startMockAiServer } from './helpers/t008-ai-mock.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const executablePath = join(root, 'release/3.0/mac-arm64/mac-arm64/开大智达舱.app/Contents/MacOS/开大智达舱')
const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-packaged-'))
const mock = await startMockAiServer({
  models: ['deepseek-ai/DeepSeek-V4-Flash', 'moonshotai/Kimi-K2.7-Code', 'gpt-4o-mini'],
})
const env = { ...process.env, KAIDA_E2E_USERDATA: userData }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath, args: [], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.locator('[data-settings-version]').getByText('v3.0', { exact: true }).waitFor()
  assert.equal(await page.getByRole('region', { name: '保存配置' }).isVisible(), true, '打包后保存栏不可见')
  await page.locator('#provider-custom').click()
  await page.locator('#custom-base-url').fill(`${mock.origin}/v1`)
  await page.locator('#custom-api-key').fill(mock.apiKey)
  await page.locator('#fetch-models-btn').click()
  await page.getByRole('heading', { name: '获取模型' }).waitFor()
  await page.getByText('DeepSeek', { exact: true }).waitFor()
  const dialog = page.getByRole('heading', { name: '获取模型' }).locator('xpath=ancestor::section[1]')
  await dialog.locator('label').filter({ hasText: 'gpt-4o-mini' }).locator('input[type="checkbox"]').check()
  await page.locator('#confirm-models-btn').click()
  await page.locator('#save-btn').click()
  await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
  await page.locator('#custom-base-url').fill('')
  await page.locator('#save-btn').click()
  await page.getByText('请填写自定义 API 地址', { exact: true }).first().waitFor()
  assert.equal(await page.locator('[data-notification-kind="error"]').count(), 1)
  console.log(JSON.stringify({ ok: true, version: '3.0', packaged: true, models: 3, notification: true }))
} finally {
  await app.close()
  await mock.close()
}
