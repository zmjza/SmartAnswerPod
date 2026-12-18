import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

const out = resolve('liran_docs/evidence/T009-ui')
const runDir = resolve('.playwright', `t009-ui-${process.pid}-${Date.now()}`)
mkdirSync(out, { recursive: true })
mkdirSync(runDir, { recursive: true })
const sha = (data) => createHash('sha256').update(data).digest('hex')

function makeRow(index, overrides = {}) {
  const stem = `T009-UI-题干-${index}`
  const options = [`T009-UI-甲-${index}`, `T009-UI-乙-${index}`]
  return {
    qtype: 'single',
    stem,
    options,
    answer_texts: [options[0]],
    content_hash: contentHash('single', stem, options),
    course_names: [`T009-UI-课程-${index}`],
    source: 'import',
    verified: false,
    conflict: false,
    updated_at: new Date(1_700_200_000_000 + index * 1000).toISOString(),
    ...overrides,
  }
}

const server = await startBankServer([
  makeRow(1),
  makeRow(2),
  makeRow(3),
  makeRow(4, { verified: true, conflict: true }),
  makeRow(5, { verified: true }),
])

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

async function capture(page, name, screenshotName) {
  await page.waitForTimeout(250)
  const data = await page.evaluate(() => {
    const roots = [document.querySelector('main'), ...document.querySelectorAll('[role="dialog"]')].filter(Boolean)
    const visible = roots.flatMap((root) => [...root.querySelectorAll('*')]).filter((el) => {
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
    })
    const leaves = visible.filter((el) => {
      if (el.closest('.material-symbols-outlined')) return false
      return [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
    })
    const text = roots.map((root) => {
      const parts = []
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest('.material-symbols-outlined')) continue
        const value = node.textContent.trim()
        if (value) parts.push(value)
      }
      return parts.join(' ')
    }).join('\n').trim()
    return {
      url: location.href,
      viewport: [window.innerWidth, window.innerHeight],
      text,
      font_sizes: [...new Set(leaves.map((el) => getComputedStyle(el).fontSize))]
        .map((value) => Number.parseFloat(value))
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
      border_widths: [...new Set(visible.map((el) => getComputedStyle(el).borderTopWidth))]
        .map((value) => Number.parseFloat(value))
        .filter((value) => Number.isFinite(value) && value > 0)
        .sort((a, b) => a - b),
      overflow: { width: window.innerWidth, scroll: document.documentElement.scrollWidth },
    }
  })
  assert.equal(data.text.includes('·'), false, `${name} 可见文本仍含中点分隔`)
  assert.ok(data.font_sizes.length <= 4 && Math.min(...data.font_sizes) >= 12, `${name} 字号超限：${data.font_sizes}`)
  assert.ok(data.border_widths.every((value) => value === 0.5), `${name} 边框宽度超限：${data.border_widths}`)
  assert.ok(data.overflow.scroll <= data.overflow.width + 1, `${name} 横向溢出：${JSON.stringify(data.overflow)}`)
  const screenshotPath = resolve(out, screenshotName)
  await page.screenshot({ path: screenshotPath })
  const screenshot = readFileSync(screenshotPath)
  const evidence = {
    url: data.url,
    viewport: data.viewport,
    text: data.text,
    font_sizes: data.font_sizes,
    border_widths: data.border_widths,
    attachments: { [`liran_docs/evidence/T009-ui/${screenshotName}`]: sha(screenshot) },
  }
  const evidenceName = `${name}-evidence.json`
  writeFileSync(resolve(out, evidenceName), `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(JSON.stringify({ name, viewport: data.viewport, fontSizes: data.font_sizes, borderWidths: data.border_widths }))
  return evidenceName
}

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
    const state = globalThis.__t009UiDialogs = { openPath: '' }
    dialog.showOpenDialog = async () => state.openPath
      ? { canceled: false, filePaths: [state.openPath] }
      : { canceled: true, filePaths: [] }
    dialog.showSaveDialog = async () => ({ canceled: true })
  })

  await page.getByText('题库', { exact: true }).first().click()
  await page.getByRole('heading', { name: '选择题库操作' }).waitFor()
  await page.setViewportSize({ width: 1440, height: 900 })
  await capture(page, 'bank-home-desktop', 'bank-home-desktop.png')

  await page.getByRole('button', { name: /导出题库/ }).click()
  await page.getByRole('heading', { name: '输入导出题库密码' }).waitFor()
  await capture(page, 'bank-export-modal', 'bank-export-modal.png')
  await page.getByRole('button', { name: '取消', exact: true }).click()

  await page.setViewportSize({ width: 600, height: 760 })
  await capture(page, 'bank-home-narrow', 'bank-home-narrow.png')
  await page.setViewportSize({ width: 1440, height: 900 })

  const importPath = resolve(runDir, 'import-ui.xlsx')
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['序号', '题型', '题干', '选项A', '选项B', '选项C', '选项D', '正确答案', '所属课程', '状态'],
    ['1', '单选', 'T009-UI-重复题', '甲', '乙', '', '', '甲', 'T009-UI-课程A', '正常'],
    ['2', '单选', 'T009-UI-重复题', '乙', '甲', '', '', '甲', 'T009-UI-课程B', '正常'],
    ['3', '单选', 'T009-UI-冲突题', '甲', '乙', '', '', '甲', '', '正常'],
    ['4', '单选', 'T009-UI-冲突题', '甲', '乙', '', '', '乙', '', '正常'],
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, '题库')
  XLSX.writeFile(workbook, importPath)
  await app.evaluate((_, path) => { globalThis.__t009UiDialogs.openPath = path }, importPath)

  await page.getByRole('button', { name: /导入题库/ }).click()
  await page.getByRole('heading', { name: '输入导入题库密码' }).waitFor()
  await page.getByPlaceholder('请输入密码').fill(password)
  await page.getByRole('button', { name: '进入导入' }).click()
  await page.locator('#dropzone').waitFor()
  await page.getByRole('button', { name: '开始导入', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('#metric-duplicate')?.textContent?.trim() === '1', null, { timeout: 20000 })
  await page.getByRole('button', { name: '开始导入', exact: true }).waitFor()
  await capture(page, 'bank-import-desktop', 'bank-import-desktop.png')

  await page.setViewportSize({ width: 600, height: 760 })
  await capture(page, 'bank-import-narrow', 'bank-import-narrow.png')
} finally {
  await app.close().catch(() => {})
  await server.close()
  rmSync(runDir, { recursive: true, force: true })
}
