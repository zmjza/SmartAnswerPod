import { app, BrowserWindow, clipboard, ipcMain, dialog, nativeImage, type IpcMainInvokeEvent } from 'electron'
import path from 'node:path'
import { basename } from 'node:path'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { addAccount, getSettings, listAccounts, patchAccount, removeAccount, saveSettings } from './store'
import { parseCsv, rowsFromMatrix } from './core/excel'
import { parsePastedAccounts, type AccountRow } from './core/excel'
import { parseBankJson } from './core/json-bank'
import {
  bankImportItemsFromJson,
  buildBankXlsx,
  parseBankXlsx,
  runBankImport,
  type BankImportItem,
} from './core/bank-xlsx'
import {
  deleteQuestions,
  listAllQuestionsForExport,
  listQuestionCourses,
  listQuestions,
  upsertQuestion,
  verifyHashesUnique,
  testConn,
} from './bank'
import { bankAccessStatus, unlockBank } from './bank-access'
import {
  applyStudentSettingsToAll,
  enqueueNewStudents,
  deleteStudentRuntime,
  getQrSnapshot,
  getHistoryPaperImage,
  getHomeworkHistory,
  loginAndRefresh,
  isRunning,
  isStudentLocked,
  openVisual,
  refreshQrSnapshot,
  setAnswerRoundLimit,
  setCourseScope,
  setSelectedCourses,
  setWorkMode,
  signalVerified,
  snapshot,
  startSelectedCourseExecution,
  startStudent,
  stopAllStudents,
  stopStudent,
  toggleDisplay,
  onNoqrChange,
} from './workbench-coordinator'
import { onProgress } from './progress'
import { checkForUpdates, currentUpdateState, downloadUpdate, installUpdate, updaterFeed } from './ota'
import * as XLSX from 'xlsx'
import { testAllModels, testSingleModel } from './connectivity.ts'
import { concurrencyChangeLocked } from './core/concurrency.ts'
import { refreshBrowserMemorySamples } from './pool.ts'
import { PUBLIC_SUPABASE_ANON, PUBLIC_SUPABASE_URL } from './core/public-config'
import {
  fetchProviderModels,
  resolveAiEndpoint,
  resolveAiProviderConfig,
  sanitizeModelList,
  type AiEndpoint,
  type AiProvider,
} from './core/ai-provider'
import { AI_MODELS } from './core/ai-parse'

let win: BrowserWindow | null = null
const bankUnlockedWebContents = new Set<number>()
function bankLocked(event: IpcMainInvokeEvent) {
  return event.sender.isDestroyed() || !bankUnlockedWebContents.has(event.sender.id)
}

type AiConnectivityInput = {
  provider?: AiProvider
  baseUrl?: string
  apiKey?: string
  models?: string[]
}

function maskSecret(value: string): string {
  const text = String(value || '')
  if (!text) return ''
  if (text.length <= 4) return '••••'
  return `••••${text.slice(-4)}`
}

function sameModels(a: unknown, b: unknown): boolean {
  return JSON.stringify(sanitizeModelList(a)) === JSON.stringify(sanitizeModelList(b))
}

function aiConfigChanged(current: ReturnType<typeof getSettings>, partial: Record<string, unknown>): boolean {
  if (partial.ai_provider !== undefined && partial.ai_provider !== current.ai_provider) return true
  if (partial.custom_base_url !== undefined && String(partial.custom_base_url || '').trim() !== current.custom_base_url) return true
  if (partial.custom_api_key !== undefined && partial.custom_api_key !== '' && partial.custom_api_key !== '********' &&
      partial.custom_api_key !== current.custom_api_key) return true
  if (partial.siliconflow_key !== undefined && partial.siliconflow_key !== '' && partial.siliconflow_key !== '********' &&
      partial.siliconflow_key !== current.siliconflow_key) return true
  if (partial.siliconflow_models !== undefined && !sameModels(partial.siliconflow_models, current.siliconflow_models)) return true
  if (partial.custom_models !== undefined && !sameModels(partial.custom_models, current.custom_models)) return true
  return false
}

function resolveConnectivityConfig(input?: AiConnectivityInput):
  { ok: true; config: AiEndpoint & { models: string[] } } | { ok: false; error: string } {
  const saved = getSettings()
  const endpoint = resolveAiEndpoint(input || {}, saved)
  if (!endpoint.ok) return endpoint
  const provider = endpoint.endpoint.provider
  let models = sanitizeModelList(input?.models)
  if (!models.length) {
    models = provider === 'custom' ? sanitizeModelList(saved.custom_models) : sanitizeModelList(saved.siliconflow_models)
  }
  if (!models.length) {
    if (provider === 'custom') return { ok: false, error: '请先获取并选择至少一个模型' }
    models = [...AI_MODELS]
  }
  return { ok: true, config: { ...endpoint.endpoint, models } }
}

if (process.env.KAIDA_E2E_USERDATA) {
  mkdirSync(process.env.KAIDA_E2E_USERDATA, { recursive: true })
  app.setPath('userData', process.env.KAIDA_E2E_USERDATA)
}

function importExcelFromPath(p: string): { ok: boolean; error?: string; count?: number } {
  const rows = p.endsWith('.csv') ? parseCsv(readFileSync(p, 'utf8')) : (() => {
    const wb = XLSX.readFile(p)
    const sh = wb.Sheets[wb.SheetNames[0]]
    return rowsFromMatrix(XLSX.utils.sheet_to_json(sh, { header: 1, raw: false }) as string[][])
  })()
  const existing = new Set(listAccounts().map((account) => account.username))
  const addedIds: string[] = []
  let failed = 0
  for (const row of rows) {
    if (existing.has(row.username)) { failed++; continue }
    try {
      addedIds.push(addAccount(row).local_id)
      existing.add(row.username)
    } catch { failed++ }
  }
  enqueueNewStudents(addedIds)
  return { ok: failed === 0, count: addedIds.length, error: failed ? `${failed} 名学生重复或保存失败` : undefined }
}

function bankFileTimestamp(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function upsertImportedQuestion(item: BankImportItem): Promise<'added' | 'merged' | 'conflict' | 'failed'> {
  const courses = item.course_names.length ? item.course_names : ['']
  let outcome: 'added' | 'merged' | 'conflict' | null = null
  for (const course of courses) {
    const result = await upsertQuestion({
      qtype: item.qtype,
      stem: item.stem,
      options: item.options,
      answer_texts: item.answer_texts,
      course_name: course || undefined,
      source: 'import',
      verified: false,
    })
    if (result === 'failed') return 'failed'
    const kind = result === 'updated' ? 'merged' : result
    if (!outcome) outcome = kind
    else if (kind === 'conflict') outcome = 'conflict'
    else if (outcome === 'merged' && kind === 'added') outcome = 'added'
  }
  return outcome || 'failed'
}

async function importBankFromPath(filePath: string, startedAt: number) {
  const stat = statSync(filePath)
  const extension = path.extname(filePath).toLowerCase()
  let rawItems: BankImportItem[]
  let skipped = 0
  if (extension === '.json') {
    const parsed = parseBankJson(readFileSync(filePath, 'utf8'))
    rawItems = bankImportItemsFromJson(parsed.items)
    skipped = parsed.skipped
  } else if (extension === '.xlsx') {
    const parsed = parseBankXlsx(readFileSync(filePath))
    rawItems = parsed.items
    skipped = parsed.skipped
  } else {
    return { ok: false as const, error: '仅支持 JSON 或 XLSX 题库文件', durationMs: Date.now() - startedAt }
  }
  const outcome = await runBankImport(rawItems, {
    upsert: upsertImportedQuestion,
    verifyHashes: verifyHashesUnique,
  })
  return {
    ok: true as const,
    fileName: basename(filePath),
    fileSize: stat.size,
    durationMs: Date.now() - startedAt,
    added: outcome.added,
    merged: outcome.merged,
    conflict: outcome.conflict,
    duplicate: outcome.duplicate,
    skipped,
    failed: outcome.failed,
    readbackConfirmed: outcome.readbackConfirmed,
    ...(outcome.readbackConfirmed ? {} : { error: outcome.readbackError || '导入后回读未确认' }),
  }
}

async function handleBankImport(event: IpcMainInvokeEvent) {
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码' }
  const picked = await dialog.showOpenDialog({
    title: '导入题库',
    filters: [{ name: '题库文件（JSON / XLSX）', extensions: ['json', 'xlsx'] }],
    properties: ['openFile'],
  })
  if (picked.canceled || !picked.filePaths[0]) return { ok: true, canceled: true }
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码' }
  const startedAt = Date.now()
  try {
    return await importBankFromPath(picked.filePaths[0], startedAt)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '题库文件导入失败',
      durationMs: Date.now() - startedAt,
    }
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 760,
    backgroundColor: '#F5F3FF',
    frame: false,
    titleBarStyle: 'hidden',
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  const webContents = win.webContents
  webContents.on('destroyed', () => bankUnlockedWebContents.delete(webContents.id))
  webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) bankUnlockedWebContents.delete(webContents.id)
  })
  if (process.platform === 'darwin') win.setWindowButtonVisibility(false)
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(path.join(__dirname, '../dist/index.html'))
}

function pushSnap() {
  win?.webContents.send('kaida:snapshot', snapshot())
}

function bootstrapEnv() {
  const envFile = process.env.KAIDA_E2E_ENV
  if (envFile && existsSync(envFile)) {
    try {
      const d = JSON.parse(readFileSync(envFile, 'utf8')) as { url?: string; anon?: string; key?: string }
      if (d.url) process.env.KAIDA_SUPABASE_URL = d.url
      if (d.anon) process.env.KAIDA_SUPABASE_ANON = d.anon
      if (d.key) process.env.KAIDA_SILICONFLOW_KEY = d.key
    } catch {
      /* 本机 E2E env 读失败则跳过 */
    }
  }
  const siliconflow_key = process.env.KAIDA_SILICONFLOW_KEY || ''
  const supabase_url = process.env.KAIDA_SUPABASE_URL || ''
  const supabase_anon = process.env.KAIDA_SUPABASE_ANON || ''
  if (!supabase_url && !siliconflow_key) return
  const cur = getSettings()
  const patch: Record<string, string> = {}
  if (!cur.supabase_url || !cur.supabase_anon) {
    patch.supabase_url = PUBLIC_SUPABASE_URL
    patch.supabase_anon = PUBLIC_SUPABASE_ANON
  }
  if (supabase_url && !cur.supabase_url) patch.supabase_url = supabase_url
  if (supabase_anon && !cur.supabase_anon) patch.supabase_anon = supabase_anon
  if (siliconflow_key && !cur.siliconflow_key) patch.siliconflow_key = siliconflow_key
  if (Object.keys(patch).length) saveSettings(patch)
}

function bootstrapAccountsFromEnv() {
  const p = process.env.KAIDA_ACCOUNTS_JSON
  if (!p || !existsSync(p)) return
  let arr: { name?: string; user?: string; username?: string; pass?: string; password?: string }[] = []
  try {
    arr = JSON.parse(readFileSync(p, 'utf8')) as typeof arr
  } catch {
    return
  }
  const have = new Set(listAccounts().map((a) => a.username))
  for (const r of arr) {
    const username = String(r.user || r.username || '')
    const password = String(r.pass || r.password || '')
    const name = String(r.name || '学生')
    if (!username || !password || have.has(username)) continue
    addAccount({ name, username, password })
    have.add(username)
  }
}

app.whenReady().then(() => {
  bootstrapEnv()
  bootstrapAccountsFromEnv()
  if (process.env.KAIDA_E2E_STORE === '1') {
    const round = process.env.KAIDA_E2E_STORE_ROUND || 'save'
    const out = process.env.KAIDA_E2E_STORE_OUT || '/tmp/kaida-e2e-store.json'
    const bin = path.join(app.getPath('userData'), 'kaida-store.bin')
    if (round === 'save') {
      const r = saveSettings({
        siliconflow_key: 'siliconflow-test-placeholder',
        supabase_url: 'https://example.supabase.co',
        supabase_anon: 'supabase-public-test-placeholder',
        account_parallel: 2,
        course_parallel: 2,
        browser_visible_default: false,
        log_enabled: true,
      })
      const csvPath = process.env.KAIDA_EXCEL_PATH || '/tmp/kaida-e2e-accounts.csv'
      if (!existsSync(csvPath)) {
        writeFileSync(csvPath, '姓名,账号,密码\n张同学,000000000001,pass1\n李同学,000000000002,pass2\n')
      }
      const imp = importExcelFromPath(csvPath)
      const s = getSettings()
      const acc = listAccounts()
      const raw = existsSync(bin) ? readFileSync(bin) : Buffer.from('')
      const text = raw.toString('utf8')
      writeFileSync(out, JSON.stringify({
        round,
        saveOk: r.ok,
        saveErr: r.error || '',
        keyRoundtrip: s.siliconflow_key === 'siliconflow-test-placeholder',
        url: s.supabase_url,
        importCount: imp.count || 0,
        names: acc.map((a) => a.name),
        users: acc.map((a) => a.username),
        binExists: existsSync(bin),
        plaintextLeak: /siliconflow-test-placeholder|pass1|000000000001/.test(text),
      }))
      app.exit(r.ok && !/siliconflow-test-placeholder|pass1/.test(text) ? 0 : 1)
      return
    }
    const s = getSettings()
    const acc = listAccounts()
    writeFileSync(out, JSON.stringify({
      round,
      keyRoundtrip: s.siliconflow_key === 'siliconflow-test-placeholder',
      url: s.supabase_url,
      names: acc.map((a) => a.name),
      users: acc.map((a) => a.username),
      parallel: s.account_parallel,
    }))
    app.exit(s.siliconflow_key === 'siliconflow-test-placeholder' && acc.length >= 2 ? 0 : 1)
    return
  }
  createWindow()
  void checkForUpdates()
  onNoqrChange(pushSnap)
  onProgress((e) => {
    win?.webContents.send('kaida:progress', e)
    pushSnap()
  })
  if (process.env.KAIDA_E2E_DISABLE_SNAPSHOT_INTERVAL !== '1') {
    setInterval(() => { void refreshBrowserMemorySamples().finally(pushSnap) }, 2000)
  }
  if (process.env.KAIDA_AUTO_DETECT === '1') {
    setTimeout(() => {
      void loginAndRefresh()
    }, 2500)
    setInterval(() => {
      if (!existsSync('/tmp/kaida-run-now')) return
      try { unlinkSync('/tmp/kaida-run-now') } catch { /* ignore */ }
      void loginAndRefresh()
    }, 800)
  }
})

ipcMain.handle('kaida:snapshot', () => snapshot())
ipcMain.handle('kaida:settings:get', () => {
  const s = getSettings()
  return {
    ...s,
    siliconflow_key: s.siliconflow_key ? '********' : '',
    siliconflow_key_hint: maskSecret(s.siliconflow_key),
    siliconflow_key_saved: Boolean(s.siliconflow_key),
    custom_api_key: s.custom_api_key ? '********' : '',
    custom_api_key_hint: maskSecret(s.custom_api_key),
    custom_api_key_saved: Boolean(s.custom_api_key),
    siliconflow_default_models: [...AI_MODELS],
    supabase_anon: s.supabase_anon ? '********' : '',
    supabase_url: s.supabase_url,
  }
})
ipcMain.handle('kaida:settings:save', (_e, partial: Record<string, unknown>) => {
  const current = getSettings()
  if (concurrencyChangeLocked(current, partial, isRunning())) {
    return { ok: false, error: '任务运行中，本轮并发配置已锁定' }
  }
  if (isRunning() && aiConfigChanged(current, partial)) {
    return { ok: false, error: '任务运行中，本轮 AI 配置已锁定' }
  }
  const result = saveSettings(partial as never)
  if (result.ok) {
    pushSnap()
    win?.webContents.send('kaida:settings:changed', snapshot().settings)
  }
  return result
})
ipcMain.handle('kaida:settings:test', () => testConn())
ipcMain.handle('kaida:settings:connectivity', (event, input?: AiConnectivityInput) => {
  const resolved = resolveConnectivityConfig(input)
  if (!resolved.ok) {
    return { results: [], summary: resolved.error, testedAt: new Date().toISOString() }
  }
  return testAllModels(
    resolved.config,
    resolved.config.models,
    3,
    (results) => event.sender.send('kaida:settings:connectivity-progress', { results }),
  )
})
ipcMain.handle('kaida:settings:connectivity:one', (event, input: AiConnectivityInput & { model: string }) => {
  const resolved = resolveConnectivityConfig(input)
  if (!resolved.ok) {
    return { results: [], summary: resolved.error, testedAt: new Date().toISOString() }
  }
  return testSingleModel(
    resolved.config,
    input.model,
    (results) => event.sender.send('kaida:settings:connectivity-progress', { results, targetModel: input.model }),
  )
})
ipcMain.handle('kaida:settings:models', async (_e, input: AiConnectivityInput) => {
  const saved = getSettings()
  const endpoint = resolveAiEndpoint(input || {}, saved)
  if (!endpoint.ok) return endpoint
  return fetchProviderModels(endpoint.endpoint)
})
ipcMain.handle('kaida:settings:secret', (_e, provider: AiProvider) => {
  const s = getSettings()
  return {
    ok: true,
    key: provider === 'custom' ? s.custom_api_key : s.siliconflow_key,
  }
})
ipcMain.handle('kaida:accounts:list', () => listAccounts().map((a) => ({
  local_id: a.local_id,
  name: a.name,
  account: a.username,
})))
ipcMain.handle('kaida:accounts:add', (_e, row: { name: string; username: string; password: string }) => {
  if (!row.username || !row.password) return { ok: false, error: '姓名、账号、密码都要填' }
  if (listAccounts().some((a) => a.username === row.username)) return { ok: false, error: '账号已存在' }
  const added = addAccount(row)
  enqueueNewStudents([added.local_id])
  pushSnap()
  return { ok: true }
})
ipcMain.handle('kaida:accounts:update', (_e, id: string, row: { name?: string; password?: string; display_mode?: 'headless' | 'visual'; work_mode?: 'answer' | 'extract' | 'noqr' }) => {
  if (!listAccounts().some((a) => a.local_id === id)) return { ok: false, error: '账号不存在' }
  const patch: Record<string, unknown> = {}
  if (row.name?.trim()) patch.name = row.name.trim()
  if (row.password) patch.password = row.password
  if (row.display_mode) patch.display_mode = row.display_mode
  if (row.work_mode) patch.work_mode = row.work_mode
  if ((patch.display_mode || patch.work_mode) && isStudentLocked(id)) return { ok: false, error: '该学生运行中，配置已锁定' }
  if (!Object.keys(patch).length) return { ok: false, error: '没有可保存的修改' }
  patchAccount(id, patch)
  pushSnap()
  return { ok: true }
})
ipcMain.handle('kaida:accounts:remove', async (_e, id: string) => {
  try {
    await deleteStudentRuntime(id)
    removeAccount(id)
    pushSnap()
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '删除学生失败',
    }
  }
})
ipcMain.handle('kaida:accounts:removeAll', async (_e, confirmedIds: string[]) => {
  const ids = listAccounts().map((a) => a.local_id)
  if (!Array.isArray(confirmedIds) || ids.length !== confirmedIds.length || ids.some((id) => !confirmedIds.includes(id))) {
    return { ok: false, removed: 0, error: '学生账号已变化，请重新确认' }
  }
  await stopAllStudents()
  const current = listAccounts().map((a) => a.local_id)
  if (current.length !== ids.length || current.some((id) => !ids.includes(id))) return { ok: false, removed: 0, error: '学生账号已变化，请重新确认' }
  if (ids.some((id) => isStudentLocked(id))) {
    return { ok: false, removed: 0, error: '仍有浏览器关闭尚未确认，请稍后重试全部删除' }
  }
  let removed = 0
  for (const id of ids) {
    try { removeAccount(id); removed++ } catch { break }
  }
  pushSnap()
  return { ok: removed === ids.length, removed, error: removed === ids.length ? undefined : '部分账号删除失败，请核对后重试' }
})
ipcMain.handle('kaida:accounts:importExcel', async () => {
  const forced = process.env.KAIDA_EXCEL_PATH
  let p = forced || ''
  if (!p) {
    const r = await dialog.showOpenDialog({ filters: [{ name: 'Excel', extensions: ['xlsx', 'xls', 'csv'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return { ok: false, error: '未选择文件' }
    p = r.filePaths[0]
  }
  const done = importExcelFromPath(p)
  pushSnap()
  return done
})
ipcMain.handle('kaida:accounts:paste:parse', (_e, text: string) => {
  const parsed = parsePastedAccounts(String(text || ''))
  const existing = new Set(listAccounts().map((account) => account.username))
  const errors = [...parsed.errors]
  const rows = parsed.rows.filter((row) => {
    if (!existing.has(row.username)) return true
    errors.push({ line: 0, text: row.username, reason: '账号已存在' })
    return false
  })
  return { ok: true, rows, errors, skippedHeaders: parsed.skippedHeaders }
})
ipcMain.handle('kaida:accounts:paste:confirm', (_e, rows: AccountRow[]) => {
  const existing = new Set(listAccounts().map((account) => account.username))
  let imported = 0
  let failed = 0
  const addedIds: string[] = []
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.name || !row?.username || !row?.password || existing.has(row.username)) continue
    try {
      addedIds.push(addAccount({ name: row.name, username: row.username, password: row.password }).local_id)
      existing.add(row.username)
      imported++
    } catch { failed++ }
  }
  enqueueNewStudents(addedIds)
  pushSnap()
  return { ok: failed === 0, imported, error: failed ? `${failed} 名学生保存失败` : undefined }
})
ipcMain.handle('kaida:bank:importJson', (event) => handleBankImport(event))
ipcMain.handle('kaida:bank:importFile', (event) => handleBankImport(event))
ipcMain.handle('kaida:bank:exportXlsx', async (event) => {
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码' }
  const saved = await dialog.showSaveDialog({
    title: '导出题库',
    defaultPath: path.join(app.getPath('documents'), `开大题库-${bankFileTimestamp()}.xlsx`),
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
  })
  if (saved.canceled || !saved.filePath) return { ok: true, canceled: true }
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码' }
  const target = saved.filePath.toLowerCase().endsWith('.xlsx') ? saved.filePath : `${saved.filePath}.xlsx`
  const listed = await listAllQuestionsForExport()
  if (!listed.ok) return { ok: false, error: listed.error }
  const temp = `${target}.tmp-${process.pid}-${Date.now()}`
  try {
    writeFileSync(temp, buildBankXlsx(listed.rows))
    renameSync(temp, target)
    return { ok: true, fileName: basename(target), count: listed.rows.length }
  } catch (error) {
    try { if (existsSync(temp)) unlinkSync(temp) } catch { /* 临时文件清理失败不覆盖原错误 */ }
    return { ok: false, error: error instanceof Error ? `保存 Excel 失败：${error.message}` : '保存 Excel 失败' }
  }
})
ipcMain.handle('kaida:bank:access:status', () => bankAccessStatus())
ipcMain.handle('kaida:bank:unlock', (event, password: string) => {
  const result = unlockBank(String(password || ''))
  if (result.ok) bankUnlockedWebContents.add(event.sender.id)
  return result
})
ipcMain.handle('kaida:bank:list', (event, query) => {
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码', rows: [], total: 0, page: 1, pageSize: 20 }
  return listQuestions(query)
})
ipcMain.handle('kaida:bank:courses', (event) => {
  if (bankLocked(event)) return { ok: false, error: '请先输入查看题库密码', courses: [] }
  return listQuestionCourses()
})
ipcMain.handle('kaida:bank:delete', (event, ids: string[]) => {
  if (bankLocked(event)) return { requestedIds: [], deletedIds: [], failed: [], readbackConfirmed: false, error: '请先输入查看题库密码' }
  return deleteQuestions(Array.isArray(ids) ? ids : [])
})
ipcMain.handle('kaida:run:detect', async (_e, accountIds?: string[]) => {
  return loginAndRefresh(Array.isArray(accountIds) ? accountIds : undefined)
})
ipcMain.handle('kaida:run:startStudent', (_e, id: string) => {
  const result = startStudent(id)
  pushSnap()
  return result
})
ipcMain.handle('kaida:run:stopAll', async () => {
  await stopAllStudents()
  pushSnap()
  return { ok: true }
})
ipcMain.handle('kaida:settings:applyAll', (_e, id: string) => {
  const result = applyStudentSettingsToAll(id)
  pushSnap()
  return result
})
ipcMain.handle('kaida:display', async (_e, id: string, mode: 'headless' | 'visual') => {
  const result = await toggleDisplay(id, mode)
  pushSnap()
  return result
})
ipcMain.handle('kaida:workMode', async (_e, id: string, mode: 'answer' | 'extract' | 'noqr') => {
  const result = await setWorkMode(id, mode)
  pushSnap()
  return result
})
ipcMain.handle('kaida:courseScope', (_e, id: string, scope: 'all' | 'selected') => {
  const result = setCourseScope(id, scope)
  pushSnap()
  return result
})
ipcMain.handle('kaida:selectedCourses', (_e, id: string, names: string[]) => {
  const result = setSelectedCourses(id, Array.isArray(names) ? names : [])
  pushSnap()
  return result
})
ipcMain.handle('kaida:selectedCourses:start', () => {
  const result = startSelectedCourseExecution()
  pushSnap()
  return result
})
ipcMain.handle('kaida:history:list', (_e, id: string, courseName: string, homeworkName: string) =>
  getHomeworkHistory(id, courseName, homeworkName))
ipcMain.handle('kaida:history:paper', (_e, id: string, courseName: string, homeworkName: string, submittedAt: string) =>
  getHistoryPaperImage(id, courseName, homeworkName, submittedAt))
ipcMain.handle('kaida:answerRoundLimit', (_e, id: string, limit: number) => {
  const result = setAnswerRoundLimit(id, limit)
  pushSnap()
  return result
})
ipcMain.handle('kaida:openVisual', async (_e, id: string) => openVisual(id))
ipcMain.handle('kaida:qr:get', (_e, id: string) => getQrSnapshot(id))
ipcMain.handle('kaida:qr:refresh', (_e, id: string) => refreshQrSnapshot(id))
ipcMain.handle('kaida:qr:copy', (_e, id: string, version: number) => {
  const result = getQrSnapshot(id)
  if (!result.ok || !result.snapshot) return result
  if (result.snapshot.version !== version) return { ok: false, error: '该二维码已失效，请刷新后再复制' }
  const image = nativeImage.createFromDataURL(result.snapshot.image)
  if (image.isEmpty()) return { ok: false, error: '二维码图片不可用' }
  clipboard.writeImage(image)
  return { ok: true }
})
ipcMain.handle('kaida:verifyDone', async (_e, id: string) => signalVerified(id))
ipcMain.handle('kaida:stop', async (_e, id: string) => {
  const result = await stopStudent(id)
  pushSnap()
  return result
})
ipcMain.handle('kaida:ota', () => updaterFeed())
ipcMain.handle('kaida:ota:check', () => checkForUpdates())
ipcMain.handle('kaida:ota:state', () => currentUpdateState())
ipcMain.handle('kaida:ota:download', () => downloadUpdate())
ipcMain.handle('kaida:ota:install', () => installUpdate())
ipcMain.handle('kaida:window:minimize', () => { win?.minimize(); return { ok: true } })
ipcMain.handle('kaida:window:maximize', () => { if (win?.isMaximized()) win.unmaximize(); else win?.maximize(); return { ok: true, maximized: Boolean(win?.isMaximized()) } })
ipcMain.handle('kaida:window:close', () => {
  if (!win) return { ok: true }
  const choice = dialog.showMessageBoxSync(win, {
    type: 'question',
    title: '关闭程序',
    message: '确定要关闭开大智达舱吗？',
    buttons: ['取消', '关闭程序'],
    defaultId: 0,
    cancelId: 0,
  })
  if (choice === 1) win.close()
  return { ok: choice === 1 }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
