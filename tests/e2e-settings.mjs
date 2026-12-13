import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'patchright'
import { startMockAiServer } from './helpers/t008-ai-mock.mjs'

const appVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-settings-'))
const mock = await startMockAiServer()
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
  const renderer = (source) => app.evaluate(({ BrowserWindow }, script) =>
    BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(script), source)
  const rendererCall = (fn, arg) => renderer('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')')

  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.locator('[data-settings-version]').getByText(`v${appVersion}`, { exact: true }).waitFor()
  const saveBar = page.getByRole('region', { name: '保存配置' })
  assert.equal(await saveBar.isVisible(), true, '保存栏在顶部时不可见')
  const viewportHeight = await page.evaluate(() => window.innerHeight)
  const topBar = await saveBar.boundingBox()
  assert.ok(topBar && topBar.y + topBar.height <= viewportHeight + 1, '保存栏没有固定在窗口底部')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(150)
  assert.equal(await saveBar.isVisible(), true, '保存栏在滚动到底部后不可见')
  const bottomBar = await saveBar.boundingBox()
  assert.ok(bottomBar && Math.abs((topBar.y + topBar.height) - (bottomBar.y + bottomBar.height)) < 2, '保存栏滚动后位置发生变化')
  await page.evaluate(() => window.scrollTo(0, 0))

  const initialBrowserOn = await page.locator('#browser-toggle').isChecked()
  const initialLogOn = await page.locator('#log-toggle').isChecked()
  const accountInput = page.locator('#account-concurrency')
  const courseInput = page.locator('#course-concurrency')
  const accountControls = accountInput.locator('xpath=../..').getByRole('button')
  const courseControls = courseInput.locator('xpath=../..').getByRole('button')
  const accountBefore = Number(await accountInput.inputValue())
  const courseBefore = Number(await courseInput.inputValue())
  await accountControls.nth(accountBefore < 8 ? 1 : 0).click()
  await courseControls.nth(courseBefore < 6 ? 1 : 0).click()
  assert.equal(Number(await accountInput.inputValue()), accountBefore < 8 ? accountBefore + 1 : accountBefore - 1)
  assert.equal(Number(await courseInput.inputValue()), courseBefore < 6 ? courseBefore + 1 : courseBefore - 1)
  await page.locator('label:has(#browser-toggle)').click()
  await page.locator('label:has(#log-toggle)').click()
  assert.equal(await page.locator('#browser-toggle').isChecked(), !initialBrowserOn)
  assert.equal(await page.locator('#log-toggle').isChecked(), !initialLogOn)
  await page.locator('label:has(#browser-toggle)').click()
  await page.locator('label:has(#log-toggle)').click()
  assert.equal(await page.locator('#browser-toggle').isChecked(), initialBrowserOn)
  assert.equal(await page.locator('#log-toggle').isChecked(), initialLogOn)

  const saved = await rendererCall((config) => window.kaida.saveSettings({
    ai_provider: 'custom',
    custom_base_url: config.baseUrl,
    custom_api_key: config.apiKey,
    custom_models: config.models,
    account_parallel: 2,
    course_parallel: 2,
  }), { baseUrl: `${mock.origin}/v1`, apiKey: mock.apiKey, models: ['mock-beta', 'mock-alpha'] })
  assert.equal(saved.ok, true, saved.error)
  await page.waitForTimeout(600)

  await page.locator('#provider-custom').waitFor()
  await page.waitForFunction(() => document.querySelector('#custom-base-url')?.value?.endsWith('/v1'))
  assert.equal(await page.locator('#custom-base-url').inputValue(), `${mock.origin}/v1`)
  assert.equal(await page.locator('#custom-api-key').inputValue(), '')
  assert.match(await page.locator('#custom-api-key').getAttribute('placeholder'), /已保存/)
  await page.getByText('mock-beta', { exact: true }).first().waitFor()
  await page.getByText('mock-alpha', { exact: true }).first().waitFor()

  await page.locator('#fetch-models-btn').click()
  await page.getByRole('heading', { name: '获取模型' }).waitFor()
  const modelDialog = page.getByRole('heading', { name: '获取模型' }).locator('xpath=ancestor::section[1]')
  await modelDialog.getByText('mock-gamma', { exact: true }).waitFor()
  await page.locator('#model-search').fill('gamma')
  assert.equal(await modelDialog.locator('label').filter({ hasText: 'mock-alpha' }).count(), 0)
  await page.locator('#model-search').fill('')
  const gammaCheckbox = modelDialog.locator('label').filter({ hasText: 'mock-gamma' }).locator('input[type="checkbox"]')
  await gammaCheckbox.check()
  await page.locator('#confirm-models-btn').click()
  await page.getByRole('heading', { name: '获取模型' }).waitFor({ state: 'hidden' })
  await page.getByText('mock-gamma', { exact: true }).first().waitFor()
  await page.waitForTimeout(400)

  await page.locator('#save-btn').click()
  await page.waitForTimeout(1000)
  await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
  await page.waitForTimeout(3500)
  assert.equal(await page.locator('[data-notification-kind="success"]').count(), 0, '普通通知没有 3 秒消失')

  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.waitForFunction(() => document.querySelector('#custom-base-url')?.value?.endsWith('/v1'))
  assert.equal(await page.locator('#custom-base-url').inputValue(), `${mock.origin}/v1`)
  await page.getByText('mock-beta', { exact: true }).first().waitFor()
  await page.getByText('mock-gamma', { exact: true }).first().waitFor()
  assert.match(await page.locator('#custom-api-key').getAttribute('placeholder'), /已保存/)
  await page.locator('[data-model-row="mock-gamma"]').dragTo(page.locator('[data-model-row="mock-beta"]'))
  await page.waitForTimeout(300)
  const draggedOrder = await page.locator('[data-model-row]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-model-row')))
  assert.deepEqual(draggedOrder.slice(0, 3), ['mock-gamma', 'mock-beta', 'mock-alpha'])
  await page.locator('#save-btn').click()
  await page.getByText('AI 配置已保存', { exact: true }).first().waitFor()
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('设置', { exact: true }).first().click()
  await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
  await page.waitForFunction(() => document.querySelector('#custom-base-url')?.value?.endsWith('/v1'))
  const persistedOrder = await page.locator('[data-model-row]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-model-row')))
  assert.deepEqual(persistedOrder.slice(0, 3), ['mock-gamma', 'mock-beta', 'mock-alpha'])

  await rendererCall(() => {
    window.__kaidaConnectivityProgress = []
    window.__kaidaConnectivityOff = window.kaida.onConnectivityProgress((payload) => {
      window.__kaidaConnectivityProgress.push({
        targetModel: payload.targetModel || '',
        statuses: (payload.results || []).map((item) => ({ model: item.model, status: item.status })),
      })
    })
  }, null)
  await page.getByRole('button', { name: '连通性测试' }).click()
  await page.getByRole('heading', { name: 'AI 模型连通性测试' }).waitFor()
  await page.getByText('正在按受控并发检测模型…', { exact: true }).waitFor({ state: 'hidden', timeout: 120_000 })
  const progress = await renderer('window.__kaidaConnectivityProgress')
  const final = progress.filter((entry) => !entry.targetModel).at(-1).statuses
  assert.deepEqual(final.map((item) => item.model).sort(), ['mock-alpha', 'mock-beta', 'mock-gamma'])
  assert.ok(final.every((item) => item.status === 'success'))
  const peak = Math.max(...progress.map((entry) => entry.statuses.filter((item) => item.status === 'running').length))
  assert.ok(peak >= 1 && peak <= 3, '模型检测并发峰值异常：' + peak)
  const single = await rendererCall((payload) => window.kaida.testConnectivityModel(payload), {
    provider: 'custom',
    baseUrl: `${mock.origin}/v1`,
    apiKey: mock.apiKey,
    models: ['mock-beta', 'mock-gamma'],
    model: 'mock-gamma',
  })
  assert.equal(single.results.length, 1)
  assert.equal(single.results[0].model, 'mock-gamma')
  await page.getByRole('button', { name: '关闭连通性测试' }).click()

  await page.locator('#custom-base-url').fill('ftp://bad')
  await page.locator('#save-btn').click()
  await page.locator('[data-notification-kind="error"]').waitFor()
  await page.waitForTimeout(3500)
  assert.equal(await page.locator('[data-notification-kind="error"]').count(), 1, '错误通知不应自动消失')
  const errorItem = page.locator('[data-notification-message]').first()
  await errorItem.locator('button[aria-label="关闭这条消息"]').click()
  await page.locator('[data-notification-kind="error"]').waitFor({ state: 'hidden' })

  const rejected = await rendererCall((value) => window.kaida.saveSettings({ supabase_url: value }), 'service_role')
  assert.equal(rejected.ok, false)

  const snapshots = await rendererCall(async () => {
    const values = []
    const off = window.kaida.onSnapshot((value) => values.push(value))
    await new Promise((resolve) => setTimeout(resolve, 2200))
    off()
    return values
  }, null)
  assert.ok(snapshots.length >= 1, '本机状态没有持续推送')
  for (const snapshot of snapshots) {
    assert.match(snapshot.machine.cpu, /^\d+%$/)
    assert.match(snapshot.machine.memory, /^\d+%$/)
    assert.equal(snapshot.settings.ai_provider, 'custom')
    assert.equal(snapshot.settings.customModelCount, 3)
  }

  console.log(JSON.stringify({
    ok: true,
    models: final.map((item) => item.model),
    peak,
    persisted: true,
    notificationAutoDismiss: true,
    errorPersisted: true,
    singleRetest: true,
  }))
} finally {
  await app.close()
  await mock.close()
}
