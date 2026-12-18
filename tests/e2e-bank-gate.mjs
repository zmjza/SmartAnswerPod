import assert from 'node:assert/strict'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { _electron as electron } from 'patchright'

const runDir = resolve('.playwright', `t009-gate-${process.pid}-${Date.now()}`)
mkdirSync(runDir, { recursive: true })
const env = {
  ...process.env,
  VITE_DEV_SERVER_URL: '',
  KAIDA_E2E_USERDATA: runDir,
  KAIDA_SUPABASE_URL: '',
  KAIDA_SUPABASE_ANON: '',
  KAIDA_SILICONFLOW_KEY: '',
}
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: ['.'], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const renderer = (script) => app.evaluate(
    ({ BrowserWindow }, code) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(code),
    script,
  )

  await app.evaluate(({ dialog }) => {
    const state = globalThis.__t009DialogState = { open: 0, save: 0 }
    dialog.showOpenDialog = async () => {
      state.open++
      return { canceled: true, filePaths: [] }
    }
    dialog.showSaveDialog = async () => {
      state.save++
      return { canceled: true }
    }
  })

  const lockedCalls = await renderer(`(async () => {
    const out = {}
    for (const name of ['importJson', 'importBankFile', 'exportBankXlsx']) {
      const result = await window.kaida[name]()
      out[name] = { ok: result.ok, error: result.error || '' }
    }
    return out
  })()`)
  for (const [name, value] of Object.entries(lockedCalls)) {
    assert.equal(value.ok, false, `${name} 未解锁仍被允许`)
    assert.match(value.error, /请先输入查看题库密码/, `${name} 未返回门禁错误`)
  }
  const dialogsAfterLocked = await app.evaluate(() => globalThis.__t009DialogState)
  assert.deepEqual(dialogsAfterLocked, { open: 0, save: 0 }, '未解锁时打开了文件对话框')

  await page.getByText('题库', { exact: true }).first().click()
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  for (const label of ['导入题库', '查看题库', '导出题库']) {
    assert.equal(await page.getByRole('button', { name: new RegExp(label) }).count(), 1, `首页缺少${label}卡片`)
  }

  await page.getByRole('button', { name: /导入题库/ }).click()
  await page.getByRole('heading', { name: '输入导入题库密码' }).waitFor()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  assert.equal(await page.getByRole('heading', { name: '选择题库操作' }).isVisible(), true)
  assert.equal(await page.locator('#dropzone').count(), 0, '取消导入密码弹窗仍进入了导入页')

  await page.getByRole('button', { name: /导出题库/ }).click()
  await page.getByRole('heading', { name: '输入导出题库密码' }).waitFor()
  await page.getByPlaceholder('请输入密码').fill('t009-wrong-password')
  await page.getByRole('button', { name: '开始导出' }).click()
  await page.getByText(/密码错误/).waitFor()
  assert.equal((await app.evaluate(() => globalThis.__t009DialogState)).save, 0, '密码错误时打开了保存框')
  await page.getByRole('button', { name: '取消', exact: true }).click()

  await page.getByRole('button', { name: /查看题库/ }).click()
  await page.getByRole('heading', { name: '输入查看题库密码' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: '输入查看题库密码' }).count(), 0, 'Escape 未关闭密码弹窗')

  await page.setViewportSize({ width: 600, height: 760 })
  const narrow = await page.evaluate(() => ({ width: window.innerWidth, scroll: document.documentElement.scrollWidth }))
  assert.ok(narrow.scroll <= narrow.width + 1, `窄窗横向溢出：${JSON.stringify(narrow)}`)

  console.log(JSON.stringify({
    ok: true,
    lockedIpcDenied: Object.keys(lockedCalls),
    dialogCalls: dialogsAfterLocked,
    actionModals: ['import', 'export', 'view'],
    wrongPasswordNoDialog: true,
    escapeCloses: true,
    narrow,
  }))
} finally {
  await app.close()
  rmSync(runDir, { recursive: true, force: true })
}
