import assert from 'node:assert/strict'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { _electron as electron } from 'patchright'

const executablePath = resolve(
  'release/3.1/mac-arm64/mac-arm64/开大智达舱.app/Contents/MacOS/开大智达舱',
)
const runDir = resolve('.playwright', `t009-packaged-${process.pid}-${Date.now()}`)
mkdirSync(runDir, { recursive: true })
const env = {
  ...process.env,
  KAIDA_E2E_USERDATA: runDir,
  KAIDA_SUPABASE_URL: '',
  KAIDA_SUPABASE_ANON: '',
  KAIDA_SILICONFLOW_KEY: '',
}
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath, args: [], env })
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByText('题库', { exact: true }).first().click()
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  assert.equal(await page.getByText('v3.1', { exact: true }).count() >= 1, true, '打包版本不是 3.1')
  for (const label of ['导入题库', '查看题库', '导出题库']) {
    assert.equal(await page.getByRole('button', { name: new RegExp(label) }).count(), 1, `打包应用缺少${label}`)
  }
  await app.evaluate(({ dialog }) => {
    globalThis.__t009SmokeDialogs = { open: 0, save: 0 }
    dialog.showOpenDialog = async () => {
      globalThis.__t009SmokeDialogs.open++
      return { canceled: true, filePaths: [] }
    }
    dialog.showSaveDialog = async () => {
      globalThis.__t009SmokeDialogs.save++
      return { canceled: true }
    }
  })
  const locked = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`(async () => {
      const out = {}
      for (const name of ['importBankFile', 'exportBankXlsx']) {
        const result = await window.kaida[name]()
        out[name] = { ok: result.ok, error: result.error || '' }
      }
      return out
    })()`),
  )
  for (const value of Object.values(locked)) {
    assert.equal(value.ok, false)
    assert.match(value.error, /请先输入查看题库密码/)
  }
  assert.deepEqual(await app.evaluate(() => globalThis.__t009SmokeDialogs), { open: 0, save: 0 })
  console.log(JSON.stringify({ ok: true, version: '3.1', packaged: true, threeCards: true, lockedGate: true }))
} finally {
  await app.close()
  rmSync(runDir, { recursive: true, force: true })
}
