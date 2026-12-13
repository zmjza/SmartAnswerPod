import assert from 'node:assert/strict'
import { _electron as electron } from 'patchright'

if (process.env.KAIDA_REAL_SF_CHECK !== '1') {
  console.log(JSON.stringify({ ok: true, skipped: true, reason: 'set KAIDA_REAL_SF_CHECK=1 to run' }))
  process.exit(0)
}

const env = { ...process.env, VITE_DEV_SERVER_URL: '' }
delete env.ELECTRON_RUN_AS_NODE
delete env.KAIDA_E2E_USERDATA
if (process.env.KAIDA_REAL_USERDATA) env.KAIDA_E2E_USERDATA = process.env.KAIDA_REAL_USERDATA
const app = await electron.launch({ args: ['.'], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const renderer = (source) => app.evaluate(({ BrowserWindow }, script) =>
    BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(script), source)
  let settings = null
  for (let attempt = 0; attempt < 30 && !settings; attempt++) {
    settings = await renderer('window.kaida ? window.kaida.getSettings() : null').catch(() => null)
    if (!settings) await page.waitForTimeout(500)
  }
  if (!settings) {
    console.log(JSON.stringify({ ok: false, error: 'preload unavailable', url: page.url() }))
    process.exitCode = 2
  } else if (!settings.siliconflow_key_saved) {
    console.log(JSON.stringify({ ok: true, saved: false, fetched: false }))
  } else {
    await page.getByText('设置', { exact: true }).first().click()
    await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
    await page.locator('#provider-siliconflow').click()
    await page.locator('#fetch-models-btn').click()
    await page.getByRole('heading', { name: '获取模型' }).waitFor()
    await page.getByText('正在获取模型…', { exact: true }).waitFor({ state: 'hidden', timeout: 30_000 })
    const error = await page.locator('.rounded-lg.border-rose-200').count()
      ? await page.locator('.rounded-lg.border-rose-200').first().innerText()
      : ''
    const count = await page.getByRole('heading', { name: '获取模型' })
      .locator('xpath=ancestor::section[1]')
      .locator('label input[type="checkbox"]')
      .count()
    assert.equal(typeof settings.siliconflow_key_saved, 'boolean')
    console.log(JSON.stringify({ ok: !error, saved: true, fetched: !error, count, error }))
  }
} finally {
  await app.close()
}
