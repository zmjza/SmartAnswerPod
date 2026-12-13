import { createHash } from 'node:crypto'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'patchright'
import { startMockAiServer } from './helpers/t008-ai-mock.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, 'liran_docs/evidence/T008-ui')
const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-evidence-'))
const mock = await startMockAiServer({
  models: ['deepseek-ai/DeepSeek-V4-Flash', 'moonshotai/Kimi-K2.7-Code', 'gpt-4o-mini'],
})
const env = { ...process.env, VITE_DEV_SERVER_URL: '', KAIDA_E2E_USERDATA: userData }
delete env.ELECTRON_RUN_AS_NODE

const sha = (data) => createHash('sha256').update(data).digest('hex')

async function capture(page, name, screenshotName) {
  await page.waitForTimeout(300)
  const data = await page.evaluate(() => {
    const roots = [document.querySelector('main'), document.querySelector('.notification-center')].filter(Boolean)
    const visible = roots.flatMap((root) => [...root.querySelectorAll('*')]).filter((el) => {
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
    })
    const textLeaves = visible.filter((el) => {
      if (el.closest('.material-symbols-outlined')) return false
      return [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
    })
    const readText = (root) => {
      const parts = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest('.material-symbols-outlined')) continue
        const value = node.textContent.trim()
        if (value) parts.push(value)
      }
      return parts.join(' ')
    }
    return {
      url: location.href,
      viewport: [window.innerWidth, window.innerHeight],
      text: roots.map(readText).join('\n').replace(/••••\S+/g, '••••').trim(),
      font_sizes: [...new Set(textLeaves.map((el) => getComputedStyle(el).fontSize))]
        .map((value) => Number.parseFloat(value))
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
      border_widths: [...new Set(visible.map((el) => getComputedStyle(el).borderTopWidth))]
        .map((value) => Number.parseFloat(value))
        .filter((value) => Number.isFinite(value) && value > 0)
        .sort((a, b) => a - b),
      border_samples: visible
        .filter((el) => getComputedStyle(el).borderTopWidth === '1px')
        .slice(0, 8)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)}`),
      colors: [...new Set(visible.map((el) => getComputedStyle(el).color))].slice(0, 24),
    }
  })
  const screenshotPath = join(out, screenshotName)
  await page.screenshot({ path: screenshotPath })
  const screenshot = await readFile(screenshotPath)
  const evidence = { ...data, attachments: { [`liran_docs/evidence/T008-ui/${screenshotName}`]: sha(screenshot) } }
  await writeFile(join(out, `${name}-evidence.json`), `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(JSON.stringify({ name, viewport: data.viewport, fontSizes: data.font_sizes, borderWidths: data.border_widths, borderSamples: data.border_samples }))
}

const app = await electron.launch({ args: ['.'], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.setViewportSize({ width: 1440, height: 900 })
  await capture(page, 'settings-desktop', 'settings-viewport.png')

  await page.locator('#provider-custom').click()
  await page.locator('#custom-base-url').fill(`${mock.origin}/v1`)
  await page.locator('#custom-api-key').fill(mock.apiKey)
  await page.locator('#fetch-models-btn').click()
  await page.getByRole('heading', { name: '获取模型' }).waitFor()
  const dialog = page.getByRole('heading', { name: '获取模型' }).locator('xpath=ancestor::section[1]')
  for (const model of mock.models) {
    await dialog.locator('label').filter({ hasText: model }).locator('input[type="checkbox"]').check()
  }
  await page.screenshot({ path: join(out, 'models-dialog-brands.png') })
  await page.locator('#confirm-models-btn').click()
  await page.locator('#save-btn').click()
  await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
  await page.locator('#custom-api-key').locator('xpath=..').locator('button[title="复制"]').click()
  await page.getByText('API Key 已复制', { exact: true }).first().waitFor()
  const success = page.locator('[data-notification-kind="success"]')
  await success.locator('.notification-summary').click()
  await success.getByRole('button', { name: '收起' }).click()
  await page.locator('#custom-base-url').fill('')
  await page.locator('#save-btn').click({ force: true })
  await page.getByText('请填写自定义 API 地址', { exact: true }).first().waitFor()
  await capture(page, 'notifications-desktop', 'notifications-state.png')

  await page.setViewportSize({ width: 600, height: 760 })
  await capture(page, 'settings-narrow', 'settings-narrow.png')

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.locator('#provider-siliconflow').click()
  await capture(page, 'settings-siliconflow', 'settings-siliconflow.png')
} finally {
  await app.close()
  await mock.close()
}
