import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'patchright'
import { startMockAiServer } from './helpers/t008-ai-mock.mjs'

const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-notifications-'))
const mock = await startMockAiServer({
  models: ['deepseek-ai/DeepSeek-V4-Flash', 'moonshotai/Kimi-K2.7-Code', 'gpt-4o-mini'],
})
const env = {
  ...process.env,
  VITE_DEV_SERVER_URL: '',
  KAIDA_E2E_USERDATA: userData,
}
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: ['.'], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()

  await page.locator('#provider-custom').click()
  await page.locator('#custom-base-url').fill(`${mock.origin}/v1`)
  await page.locator('#custom-api-key').fill(mock.apiKey)
  await page.locator('#fetch-models-btn').click()
  await page.getByRole('heading', { name: '获取模型' }).waitFor()
  await page.getByText('deepseek-ai/DeepSeek-V4-Flash', { exact: true }).waitFor()
  assert.equal(await page.getByText('DeepSeek', { exact: true }).count(), 1, '模型没有按 DeepSeek 分组')
  assert.equal(await page.getByText('Kimi', { exact: true }).count(), 1, '模型没有按 Kimi 分组')
  assert.equal(await page.getByText('OpenAI', { exact: true }).count(), 1, '模型没有按 OpenAI 分组')

  const dialog = page.getByRole('heading', { name: '获取模型' }).locator('xpath=ancestor::section[1]')
  for (const model of mock.models) {
    await dialog.locator('label').filter({ hasText: model }).locator('input[type="checkbox"]').check()
  }
  await page.locator('#confirm-models-btn').click()
  await page.getByText('deepseek-ai/DeepSeek-V4-Flash', { exact: true }).first().waitFor()
  await page.locator('#save-btn').click()
  await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
  await page.locator('#custom-api-key').locator('xpath=..').locator('button[title="复制"]').click()
  await page.getByText('API Key 已复制', { exact: true }).first().waitFor()

  const success = page.locator('[data-notification-kind="success"]')
  const summary = success.locator('.notification-summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  await success.locator('[data-notification-message]').first().waitFor()
  const expandedCount = await success.locator('[data-notification-message]').count()
  assert.ok(expandedCount >= 2, '成功通知没有按类型分组展开')
  const firstSuccess = success.locator('[data-notification-message]').first()
  await firstSuccess.focus()
  await page.keyboard.press('Escape')
  assert.ok(await success.locator('[data-notification-message]').count() < expandedCount, 'Esc 没有关闭单条通知')

  await page.locator('#custom-base-url').fill('')
  await page.locator('#save-btn').click()
  await page.getByText('请填写自定义 API 地址', { exact: true }).first().waitFor()
  await page.locator('#custom-base-url').fill(`${mock.origin}/v1`)
  for (;;) {
    const remove = page.getByRole('button', { name: /^移除 / })
    if (await remove.count() === 0) break
    await remove.first().click()
  }
  await page.locator('#save-btn').click()
  await page.getByText('请先获取并选择至少一个模型', { exact: true }).first().waitFor()
  const errors = page.locator('[data-notification-kind="error"]')
  assert.equal(await errors.locator('[data-notification-message]').count(), 2, '不同错误没有进入同一分类堆叠')
  await errors.getByRole('button', { name: '清空错误' }).click()
  await errors.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: '恢复默认' }).click()
  const info = page.locator('[data-notification-kind="info"]')
  await info.locator('.notification-card').waitFor()
  await info.locator('.notification-card').hover()
  await page.waitForTimeout(3500)
  assert.equal(await info.count(), 1, '悬停时通知没有暂停计时')
  await page.mouse.move(8, 360)
  await page.waitForTimeout(3400)
  await info.waitFor({ state: 'hidden' })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '恢复默认' }).click()
  const reduced = page.locator('[data-notification-kind="info"] .notification-card').first()
  await reduced.waitFor()
  assert.equal(await reduced.evaluate((el) => getComputedStyle(el).animationName), 'none', '减少动态下通知仍有动画')
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  await page.setViewportSize({ width: 600, height: 760 })
  await page.getByRole('button', { name: '恢复默认' }).click()
  const narrow = page.locator('.notification-center')
  await narrow.locator('.notification-card').first().waitFor()
  const box = await narrow.boundingBox()
  assert.ok(box && box.x >= 15 && box.width <= 570, '窄窗下通知宽度越界')
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  assert.equal(noOverflow, true, '窄窗下通知导致横向滚动')
  assert.equal(await narrow.locator('.notification-close').first().isVisible(), true, '触屏窄窗下关闭按钮不可见')

  console.log(JSON.stringify({
    ok: true,
    groupedModels: mock.models.map((model) => model.split('/')[0]),
    successExpanded: expandedCount,
    errorStack: 2,
    hoverPaused: true,
    reducedMotion: true,
    narrowWidth: box?.width || 0,
  }))
} finally {
  await app.close()
  await mock.close()
}
