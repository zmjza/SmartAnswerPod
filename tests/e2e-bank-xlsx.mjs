import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import XLSX from 'xlsx'
import { _electron as electron } from 'patchright'
import { contentHash } from '../electron/core/hash.ts'
import { startBankServer } from './helpers/t009-bank-server.mjs'

const password = await new Promise((resolvePassword) => {
  const input = createInterface({ input: process.stdin, terminal: false })
  input.once('line', (line) => {
    input.close()
    resolvePassword(line)
  })
})
assert.ok(password, '需要通过标准输入提供题库密码')

const runDir = resolve('.playwright', `t009-xlsx-${process.pid}-${Date.now()}`)
mkdirSync(runDir, { recursive: true })

function makeRow(index, overrides = {}) {
  const stem = `T009-E2E-题干-${index}`
  const options = [`T009-E2E-选项甲-${index}`, `T009-E2E-选项乙-${index}`]
  return {
    qtype: 'single',
    stem,
    options,
    answer_texts: [options[0]],
    content_hash: contentHash('single', stem, options),
    course_names: [`T009-E2E-课程-${index}`],
    source: 'import',
    verified: false,
    conflict: false,
    updated_at: new Date(1_700_100_000_000 + index * 1000).toISOString(),
    ...overrides,
  }
}

const normalRows = [1, 2, 3].map((index) => makeRow(index))
const conflictRow = makeRow(4, {
  verified: true,
  conflict: true,
  course_names: ['T009-E2E-课程-4'],
})
const verifiedRow = makeRow(5, {
  verified: true,
  conflict: false,
  course_names: ['T009-E2E-原课程'],
})
const server = await startBankServer([...normalRows, conflictRow, verifiedRow])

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
  const renderer = (fn, arg) => app.evaluate(
    ({ BrowserWindow }, payload) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
      `(${payload.fn})(${JSON.stringify(payload.arg)})`,
    ),
    { fn: fn.toString(), arg },
  )
  const configured = await renderer(async (url) => window.kaida.saveSettings({ supabase_url: url, supabase_anon: 'local-test' }), server.url)
  assert.equal(configured.ok, true, configured.error || '无法保存本地题库连接')

  await app.evaluate(({ dialog }) => {
    const state = globalThis.__t009Dialogs = { open: 0, save: 0, savePath: '', openPath: '' }
    dialog.showSaveDialog = async () => {
      state.save++
      return state.savePath ? { canceled: false, filePath: state.savePath } : { canceled: true }
    }
    dialog.showOpenDialog = async () => {
      state.open++
      return state.openPath ? { canceled: false, filePaths: [state.openPath] } : { canceled: true, filePaths: [] }
    }
  })
  const setDialogs = (patch) => app.evaluate((_, value) => Object.assign(globalThis.__t009Dialogs, value), patch)
  const dialogState = () => app.evaluate(() => ({ ...globalThis.__t009Dialogs }))

  await page.getByText('题库', { exact: true }).first().click()
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  for (const label of ['导入题库', '查看题库', '导出题库']) {
    assert.equal(await page.getByRole('button', { name: new RegExp(label) }).count(), 1)
  }

  const exportPath = resolve(runDir, 'export.xlsx')
  await setDialogs({ savePath: exportPath })
  await page.getByRole('button', { name: /导出题库/ }).click()
  await page.getByRole('heading', { name: '输入导出题库密码' }).waitFor()
  await page.getByPlaceholder('请输入密码').fill(password)
  await page.getByRole('button', { name: '开始导出' }).click()
  await page.getByText('已导出 5 道题', { exact: true }).waitFor({ timeout: 15000 })
  assert.equal(existsSync(exportPath), true, '导出的 XLSX 不存在')
  const exportedBook = XLSX.readFile(exportPath, { cellFormula: true, cellStyles: true })
  assert.deepEqual(exportedBook.SheetNames, ['题库', '说明'])
  const exportedRows = XLSX.utils.sheet_to_json(exportedBook.Sheets['题库'], { header: 1, raw: false })
  assert.deepEqual(exportedRows[0].slice(0, 4), ['序号', '题型', '题干', '选项A'])
  assert.equal(exportedRows.length, 6, '导出未包含全部测试行')
  assert.ok(exportedRows.some((row) => row[exportedRows[0].length - 1] === '冲突'), '导出未标记冲突状态')
  assert.ok(exportedBook.Sheets['题库']['!cols'], '导出缺少列宽')
  assert.ok(exportedBook.Sheets['题库']['!autofilter'], '导出缺少筛选')

  const dialogBeforeCancel = await dialogState()
  await setDialogs({ savePath: '' })
  await page.getByRole('button', { name: /导出题库/ }).click()
  await page.waitForTimeout(400)
  assert.equal((await dialogState()).save, dialogBeforeCancel.save + 1, '已解锁时再次导出仍要求密码')
  assert.equal(await page.getByText('导出题库失败', { exact: true }).count(), 0, '取消保存误报错误')

  const failPath = resolve(runDir, 'should-not-exist.xlsx')
  server.state.failReads = true
  await setDialogs({ savePath: failPath })
  await page.getByRole('button', { name: /导出题库/ }).click()
  await page.getByText(/题库导出读取失败|HTTP 503/).first().waitFor({ timeout: 15000 })
  server.state.failReads = false
  assert.equal(existsSync(failPath), false, '导出失败留下了目标文件')
  assert.equal(readdirSync(runDir).some((name) => name.startsWith('should-not-exist.xlsx.tmp-')), false, '导出失败留下了临时文件')

  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  await page.getByRole('button', { name: /导入题库/ }).click()
  await page.locator('#dropzone').waitFor()

  const runImport = async (filePath) => {
    await setDialogs({ openPath: filePath })
    await page.getByRole('button', { name: '开始导入', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('#btn-text')?.textContent?.trim() === '开始导入', null, { timeout: 20000 })
    return page.evaluate(() => ({
      added: Number(document.querySelector('#metric-added')?.textContent || 0),
      merged: Number(document.querySelector('#metric-merged')?.textContent || 0),
      conflict: Number(document.querySelector('#metric-conflict')?.textContent || 0),
      duplicate: Number(document.querySelector('#metric-duplicate')?.textContent || 0),
      skipped: Number(document.querySelector('#metric-skipped')?.textContent || 0),
      failed: Number(document.querySelector('#metric-failed')?.textContent || 0),
      status: document.querySelector('#status-text')?.textContent?.trim() || '',
      badge: document.querySelector('#status-banner > span')?.textContent?.trim() || '',
    }))
  }

  const roundTrip = await runImport(exportPath)
  assert.deepEqual(
    { added: roundTrip.added, merged: roundTrip.merged, conflict: roundTrip.conflict, duplicate: roundTrip.duplicate, skipped: roundTrip.skipped, failed: roundTrip.failed },
    { added: 0, merged: 4, conflict: 1, duplicate: 0, skipped: 0, failed: 0 },
    '导出文件回导统计不正确',
  )
  assert.equal(server.rows.size, 5, '导出文件回导改变了云端行数')
  assert.equal(roundTrip.badge, '已同步到云端')

  const customPath = resolve(runDir, 'custom.xlsx')
  const newStem = 'T009-E2E-新增去重题'
  const newOptions = ['T009-E2E-甲', 'T009-E2E-乙']
  const fileConflictStem = 'T009-E2E-文件冲突题'
  const statusConflictStem = 'T009-E2E-状态冲突题'
  const matrix = [
    ['序号', '题型', '题干', '选项A', '选项B', '选项C', '选项D', '正确答案', '所属课程', '状态'],
    ['1', '单选', newStem, newOptions[0], newOptions[1], '', '', newOptions[0], 'T009-E2E-课程A', '正常'],
    ['2', '单选', newStem, newOptions[1], newOptions[0], '', '', newOptions[0], 'T009-E2E-课程B', '正常'],
    ['3', '单选', fileConflictStem, '甲', '乙', '', '', '甲', '', '正常'],
    ['4', '单选', fileConflictStem, '甲', '乙', '', '', '乙', '', '正常'],
    ['5', '单选', statusConflictStem, '甲', '乙', '', '', '甲', '', '冲突'],
    ['6', '单选', verifiedRow.stem, verifiedRow.options[0], verifiedRow.options[1], '', '', verifiedRow.options[1], 'T009-E2E-冲突课程', '正常'],
    ['7', '单选', 'T009-E2E-公式题', '甲', '乙', '', '', '甲', '', '正常'],
  ]
  const customBook = XLSX.utils.book_new()
  const customSheet = XLSX.utils.aoa_to_sheet(matrix)
  customSheet['D8'] = { t: 'n', v: 2, f: '1+1' }
  XLSX.utils.book_append_sheet(customBook, customSheet, '题库')
  XLSX.writeFile(customBook, customPath)

  const custom = await runImport(customPath)
  assert.deepEqual(
    { added: custom.added, merged: custom.merged, conflict: custom.conflict, duplicate: custom.duplicate, skipped: custom.skipped, failed: custom.failed },
    { added: 1, merged: 0, conflict: 3, duplicate: 1, skipped: 1, failed: 0 },
    '自定义 XLSX 去重冲突统计不正确',
  )
  assert.equal(server.rows.size, 6, '导入写入数量不正确')
  const newHash = contentHash('single', newStem, newOptions)
  const newRows = [...server.rows.values()].filter((row) => row.content_hash === newHash)
  assert.equal(newRows.length, 1, '同题不同课程写入了重复行')
  assert.deepEqual(newRows[0].course_names.sort(), ['T009-E2E-课程A', 'T009-E2E-课程B'].sort())
  assert.equal([...server.rows.values()].some((row) => row.stem === fileConflictStem), false, '文件内冲突题被写入')
  assert.equal([...server.rows.values()].some((row) => row.stem === statusConflictStem), false, '状态冲突题被写入')
  const afterVerified = [...server.rows.values()].find((row) => row.content_hash === verifiedRow.content_hash)
  assert.deepEqual(afterVerified.answer_texts, verifiedRow.answer_texts, '云端冲突覆盖了已验证答案')
  assert.equal(afterVerified.conflict, true, '云端冲突未标记 conflict')
  const allHashes = [...server.rows.values()].map((row) => row.content_hash)
  assert.equal(new Set(allHashes).size, allHashes.length, '云端出现重复 content_hash')

  const jsonPath = resolve(runDir, 'legacy.json')
  const jsonQuestion = {
    qtype: 'single',
    stem: 'T009-E2E-旧JSON题',
    options: ['T009-E2E-JSON甲', 'T009-E2E-JSON乙'],
    answer_texts: ['T009-E2E-JSON甲'],
    course_name: 'T009-E2E-JSON课程',
  }
  writeFileSync(jsonPath, JSON.stringify([jsonQuestion]), 'utf8')
  const jsonFirst = await runImport(jsonPath)
  assert.deepEqual(
    { added: jsonFirst.added, merged: jsonFirst.merged, conflict: jsonFirst.conflict, skipped: jsonFirst.skipped, failed: jsonFirst.failed },
    { added: 1, merged: 0, conflict: 0, skipped: 0, failed: 0 },
    '旧 JSON 格式导入失败',
  )
  const jsonSecond = await runImport(jsonPath)
  assert.equal(jsonSecond.merged, 1, '旧 JSON 重复导入未合并')
  assert.equal(server.rows.size, 7, 'JSON 导入后云端行数不正确')

  await page.getByRole('button', { name: '← 返回题库' }).click()
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  await page.getByRole('button', { name: /查看题库/ }).click()
  await page.getByRole('heading', { name: '查看题库', exact: true }).waitFor()
  await page.getByText(/共 7 题，第 1\/1 页/).waitFor()
  const jsonRow = page.locator('tbody tr').filter({ hasText: 'T009-E2E-旧JSON题' }).first()
  await jsonRow.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await page.getByText('已删除并回读确认 1 条', { exact: true }).waitFor({ timeout: 15000 })
  assert.equal(server.rows.size, 6, '查看页删除没有真实回读并移除云端行')

  const beforeReloadDialog = await dialogState()
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  const afterReload = await renderer(async () => {
    const result = await window.kaida.exportBankXlsx()
    return { ok: result.ok, error: result.error || '' }
  })
  assert.equal(afterReload.ok, false, '刷新后仍可绕过题库密码')
  assert.match(afterReload.error, /请先输入查看题库密码/)
  assert.equal((await dialogState()).save, beforeReloadDialog.save, '刷新后未解锁仍打开了保存框')

  console.log(JSON.stringify({
    ok: true,
    exportedRows: 5,
    roundTrip: { merged: roundTrip.merged, conflict: roundTrip.conflict },
    customImport: { added: custom.added, duplicate: custom.duplicate, conflict: custom.conflict, skipped: custom.skipped },
    jsonImport: { added: jsonFirst.added, repeatMerged: jsonSecond.merged },
    viewDeleteRegression: true,
    serverRows: server.rows.size,
    cancelNoError: true,
    failureNoPartial: true,
    reloadLocksBank: true,
  }))
} finally {
  await app.close().catch(() => {})
  await server.close()
  rmSync(runDir, { recursive: true, force: true })
}
