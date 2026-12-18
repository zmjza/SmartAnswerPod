import { deflateRawSync, inflateRawSync } from 'node:zlib'
import * as XLSX from 'xlsx'
import {
  contentHash,
  hasReadableQuestionText,
  matchOptionText,
  normalizeOption,
  sameAnswerTexts,
  toHalfWidth,
  type QType,
} from './hash.ts'

export type BankXlsxRow = {
  qtype: QType
  stem: string
  options: string[]
  answer_texts: string[]
  course_names?: string[]
  conflict?: boolean
  updated_at?: string
}

export type BankImportItem = {
  qtype: QType
  stem: string
  options: string[]
  answer_texts: string[]
  course_names: string[]
  statusConflict?: boolean
}

export type ParsedBankXlsx = {
  items: BankImportItem[]
  skipped: number
}

export type PreparedBankImport = {
  items: BankImportItem[]
  duplicate: number
  conflict: number
}

export type BankImportUpsertKind = 'added' | 'merged' | 'conflict' | 'failed'

export type BankImportRunResult = {
  added: number
  merged: number
  conflict: number
  duplicate: number
  failed: number
  readbackConfirmed: boolean
  readbackError?: string
}

export const BANK_SHEET_NAME = '题库'
export const BANK_INFO_SHEET_NAME = '说明'

const QTYPE_LABELS: Record<QType, string> = {
  single: '单选',
  multiple: '多选',
  judge: '判断',
}

const INFO_ROWS: [string, string][] = [
  ['工作表', '“题库”表一行一题；“说明”表解释本文件的阅读和导入方式。'],
  ['题型', '单选、多选、判断。'],
  ['选项', '每个选项独立一列，从选项A开始，至少保留 A 到 D；选项较多时自动增加列。'],
  ['正确答案', '显示选项正文；多个答案在同一个单元格内换行。'],
  ['所属课程', '多个课程用顿号“、”分隔。'],
  ['状态', '正常或冲突；状态为冲突的题目导入时会跳过，不写入可用题库。'],
  ['导入规则', '同题同答案合并课程并计为重复；同题不同答案按冲突处理且不写入；公式单元格按无效行跳过。'],
  ['再次导入', '本文件无需转换即可通过“导入题库”再次导入。'],
]

function optionHeader(index: number): string {
  return `选项${index < 26 ? String.fromCharCode(65 + index) : index + 1}`
}

function createReadableSheet(matrix: string[][], widths: number[]) {
  const sheet = XLSX.utils.aoa_to_sheet(matrix)
  sheet['!cols'] = widths.map((wch) => ({ wch }))
  sheet['!rows'] = [{ hpt: 24 }]
  if (matrix.length > 0) {
    sheet['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: matrix.length - 1, c: matrix[0].length - 1 },
      }),
    }
  }
  for (let row = 0; row < matrix.length; row++) {
    for (let col = 0; col < matrix[0].length; col++) {
      const address = XLSX.utils.encode_cell({ r: row, c: col })
      const cell = sheet[address] as XLSX.CellObject | undefined
      if (!cell) continue
      cell.t = 's'
      cell.v = String(cell.v ?? '')
      cell.s = row === 0
        ? { font: { bold: true }, alignment: { wrapText: true, vertical: 'center' } }
        : { alignment: { wrapText: true, vertical: 'top' } }
    }
  }
  return sheet
}

export function buildBankWorkbook(rows: BankXlsxRow[]): XLSX.WorkBook {
  const optionCount = Math.max(4, ...rows.map((row) => (Array.isArray(row.options) ? row.options.length : 0)))
  const headers = [
    '序号', '题型', '题干',
    ...Array.from({ length: optionCount }, (_, index) => optionHeader(index)),
    '正确答案', '所属课程', '状态',
  ]
  const matrix: string[][] = [headers]
  rows.forEach((row, index) => {
    const options = Array.isArray(row.options) ? row.options : []
    const answers = Array.isArray(row.answer_texts) ? row.answer_texts : []
    const courses = Array.isArray(row.course_names) ? row.course_names.filter((name) => String(name || '').trim()) : []
    const paddedOptions = Array.from({ length: optionCount }, (_, optionIndex) => String(options[optionIndex] ?? ''))
    matrix.push([
      String(index + 1),
      QTYPE_LABELS[row.qtype] || '单选',
      String(row.stem ?? ''),
      ...paddedOptions,
      answers.join('\n'),
      courses.join('、'),
      row.conflict ? '冲突' : '正常',
    ])
  })
  const widths = [
    6, 8, 58,
    ...Array.from({ length: optionCount }, () => 26),
    32, 24, 10,
  ]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, createReadableSheet(matrix, widths), BANK_SHEET_NAME)
  XLSX.utils.book_append_sheet(
    workbook,
    createReadableSheet([['项目', '说明'], ...INFO_ROWS], [16, 96]),
    BANK_INFO_SHEET_NAME,
  )
  return workbook
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let value = i
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1)
    }
    table[i] = value >>> 0
  }
  return table
})()

function crc32(data: Buffer): number {
  let crc = 0xffffffff
  for (const byte of data) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff]
  return (crc ^ 0xffffffff) >>> 0
}

type ZipEntry = { name: string; data: Buffer }

function readZipEntries(buffer: Buffer): ZipEntry[] {
  let eocd = -1
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65557); index--) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index
      break
    }
  }
  if (eocd < 0) throw new Error('XLSX 压缩结构无效')
  const total = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  const entries: ZipEntry[] = []
  for (let index = 0; index < total; index++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('XLSX 目录结构无效')
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('XLSX 文件头无效')
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
    let data: Buffer
    if (method === 0) data = Buffer.from(compressed)
    else if (method === 8) data = inflateRawSync(compressed)
    else throw new Error('XLSX 使用了不支持的压缩方式')
    entries.push({ name, data })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function writeZipEntries(entries: ZipEntry[]): Buffer {
  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const compressed = deflateRawSync(entry.data)
    const checksum = crc32(entry.data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(entry.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    chunks.push(local, name, compressed)
    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(20, 6)
    header.writeUInt16LE(0x0800, 8)
    header.writeUInt16LE(8, 10)
    header.writeUInt32LE(checksum, 16)
    header.writeUInt32LE(compressed.length, 20)
    header.writeUInt32LE(entry.data.length, 24)
    header.writeUInt16LE(name.length, 28)
    header.writeUInt32LE(offset, 42)
    central.push(header, name)
    offset += local.length + name.length + compressed.length
  }
  const centralDirectory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralDirectory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, centralDirectory, end])
}

function styleSheetXml(xml: string): { xml: string; wrapStyle: number; headerStyle: number } {
  let result = xml
  let boldFontIndex = 0
  const fonts = result.match(/<fonts count="(\d+)">([\s\S]*?)<\/fonts>/)
  if (fonts) {
    boldFontIndex = Number(fonts[1])
    result = result.replace(
      fonts[0],
      `<fonts count="${boldFontIndex + 1}">${fonts[2]}<font><b/><sz val="12"/><color theme="1"/><name val="Calibri"/><family val="2"/></font></fonts>`,
    )
  }
  let headerFillIndex = 0
  const fills = result.match(/<fills count="(\d+)">([\s\S]*?)<\/fills>/)
  if (fills) {
    headerFillIndex = Number(fills[1])
    result = result.replace(
      fills[0],
      `<fills count="${headerFillIndex + 1}">${fills[2]}<fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/><bgColor indexed="64"/></patternFill></fill></fills>`,
    )
  }
  let wrapStyle = 1
  let headerStyle = 2
  const xfs = result.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/)
  if (xfs) {
    const base = Number(xfs[1])
    wrapStyle = base
    headerStyle = base + 1
    result = result.replace(
      xfs[0],
      `<cellXfs count="${base + 2}">${xfs[2]}<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="${boldFontIndex}" fillId="${headerFillIndex}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs>`,
    )
  }
  return { xml: result, wrapStyle, headerStyle }
}

function applySheetStyle(xml: string, wrapStyle: number, headerStyle: number): string {
  return xml.replace(/<c\b([^>]*?)(\/?)>/g, (match, attrs: string, selfClose: string) => {
    const ref = attrs.match(/\sr="([A-Z]+\d+)"/)?.[1]
    if (!ref) return match
    const row = Number(ref.match(/\d+/)?.[0] || 1)
    const style = row <= 1 ? headerStyle : wrapStyle
    const cleanAttrs = attrs.replace(/\ss="[^"]*"/g, '')
    return `<c${cleanAttrs} s="${style}"${selfClose ? '/' : ''}>`
  })
}

function applyReadableStyles(buffer: Buffer): Buffer {
  const entries = readZipEntries(buffer)
  let wrapStyle = 1
  let headerStyle = 2
  const styles = entries.find((entry) => entry.name === 'xl/styles.xml')
  if (styles) {
    const styled = styleSheetXml(styles.data.toString('utf8'))
    styles.data = Buffer.from(styled.xml, 'utf8')
    wrapStyle = styled.wrapStyle
    headerStyle = styled.headerStyle
  }
  for (const entry of entries) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name)) continue
    entry.data = Buffer.from(applySheetStyle(entry.data.toString('utf8'), wrapStyle, headerStyle), 'utf8')
  }
  return writeZipEntries(entries)
}

export function buildBankXlsx(rows: BankXlsxRow[]): Buffer {
  const workbook = buildBankWorkbook(rows)
  const raw = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer
  return applyReadableStyles(raw)
}

function normalizeHeaderKey(value: unknown): string {
  return toHalfWidth(String(value ?? '')).toLowerCase().replace(/[\s_\-:：*()（）]/g, '')
}

function parseOptionColumn(key: string): number | null {
  const match = key.match(/^(?:选项|option)?([a-z]|\d{1,2})$/)
  if (!match) return null
  const token = match[1]
  if (/^[a-z]$/.test(token)) return token.charCodeAt(0) - 97
  const numeric = Number(token)
  return numeric >= 1 && numeric <= 99 ? numeric - 1 : null
}

type HeaderMapping = {
  qtypeCol?: number
  stemCol?: number
  answerCol?: number
  courseCol?: number
  statusCol?: number
  combinedOptionCol?: number
  optionColumns: { col: number; index: number }[]
  recognized: number
}

function headerMapping(headerCells: string[]): HeaderMapping {
  const mapping: HeaderMapping = { optionColumns: [], recognized: 0 }
  headerCells.forEach((cell, col) => {
    const key = normalizeHeaderKey(cell)
    if (!key) return
    if (mapping.qtypeCol === undefined && ['题型', '类型', 'qtype', 'type', 'questiontype'].includes(key)) {
      mapping.qtypeCol = col
      mapping.recognized++
      return
    }
    if (mapping.stemCol === undefined && ['题干', '题目', '问题', 'stem', 'question', 'title'].includes(key)) {
      mapping.stemCol = col
      mapping.recognized++
      return
    }
    if (mapping.answerCol === undefined && ['正确答案', '答案', 'answer', 'answers', 'correctanswer', 'correctanswers'].includes(key)) {
      mapping.answerCol = col
      mapping.recognized++
      return
    }
    if (mapping.courseCol === undefined && ['所属课程', '课程', 'course', 'courses', 'coursename', 'coursenames'].includes(key)) {
      mapping.courseCol = col
      mapping.recognized++
      return
    }
    if (mapping.statusCol === undefined && ['状态', 'status', 'conflict', '是否冲突'].includes(key)) {
      mapping.statusCol = col
      mapping.recognized++
      return
    }
    if (['序号', '编号', 'index', 'no', 'number'].includes(key)) {
      mapping.recognized++
      return
    }
    if (mapping.combinedOptionCol === undefined && ['选项', 'options', 'option', 'choices', 'choice'].includes(key)) {
      mapping.combinedOptionCol = col
      mapping.recognized++
      return
    }
    const optionIndex = parseOptionColumn(key)
    if (optionIndex !== null) {
      mapping.optionColumns.push({ col, index: optionIndex })
      mapping.recognized++
    }
  })
  return mapping
}

function mappingMissing(mapping: HeaderMapping): string[] {
  const missing: string[] = []
  if (mapping.qtypeCol === undefined) missing.push('题型')
  if (mapping.stemCol === undefined) missing.push('题干')
  if (mapping.answerCol === undefined) missing.push('正确答案')
  if (mapping.combinedOptionCol === undefined && mapping.optionColumns.length === 0) missing.push('选项列')
  return missing
}

function cellAt(sheet: XLSX.WorkSheet, row: number, col: number): XLSX.CellObject | undefined {
  return sheet[XLSX.utils.encode_cell({ r: row, c: col })] as XLSX.CellObject | undefined
}

function cellHasValue(cell: XLSX.CellObject | undefined): boolean {
  return Boolean(cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== '')
}

function cellHasFormula(cell: XLSX.CellObject | undefined): boolean {
  return Boolean(cell && (typeof cell.f === 'string' || typeof cell.F === 'string'))
}

function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return ''
  if (cell.t === 'b') return cell.v ? 'TRUE' : 'FALSE'
  return String(cell.v).replace(/\r\n/g, '\n').trim()
}

function parseQType(value: string): QType | null {
  const key = toHalfWidth(value).toLowerCase().replace(/[\s_-]/g, '')
  if (['单选', '单选题', 'single', 'singlechoice', '1'].includes(key)) return 'single'
  if (['多选', '多选题', 'multiple', 'multiplechoice', 'multi', '2'].includes(key)) return 'multiple'
  if (['判断', '判断题', 'judge', 'truefalse', 'boolean', '3'].includes(key)) return 'judge'
  return null
}

function splitLines(value: string): string[] {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
}

function statusIsConflict(value: string): boolean {
  const key = toHalfWidth(value).trim().toLowerCase().replace(/[\s_-]+/g, '')
  if (!key) return false
  if (['冲突', '有冲突', '是', 'true', 'yes', 'y', '1', 'conflict'].includes(key)) return true
  if (['正常', '无冲突', '非冲突', '否', 'false', 'no', 'n', '0', 'noconflict', 'notconflict'].includes(key)) return false
  return /冲突|conflict/.test(key) && !/(?:无|非|不)冲突|noconflict/.test(key)
}

function selectImportSheet(workbook: XLSX.WorkBook): XLSX.WorkSheet {
  const preferred = workbook.SheetNames.includes(BANK_SHEET_NAME)
    ? workbook.Sheets[BANK_SHEET_NAME]
    : workbook.SheetNames
      .filter((name) => name !== BANK_INFO_SHEET_NAME)
      .map((name) => workbook.Sheets[name])
      .find((sheet) => sheet && sheet['!ref'])
  if (!preferred || !preferred['!ref']) throw new Error('题库表格为空')
  return preferred
}

export function parseBankXlsx(input: Buffer | Uint8Array): ParsedBankXlsx {
  let workbook: XLSX.WorkBook
  try {
    workbook = XLSX.read(Buffer.from(input), { type: 'buffer', cellFormula: true, cellDates: false })
  } catch {
    throw new Error('Excel 文件无法读取')
  }
  const sheet = selectImportSheet(workbook)
  const range = XLSX.utils.decode_range(sheet['!ref']!)
  let headerRow = -1
  let mapping: HeaderMapping | null = null
  let bestPartial: HeaderMapping | null = null
  let hasAnyValue = false
  for (let row = range.s.r; row <= range.e.r; row++) {
    for (let col = range.s.c; col <= range.e.c; col++) {
      if (cellHasValue(cellAt(sheet, row, col))) hasAnyValue = true
    }
    if (row > range.s.r + 30) continue
    const cells = Array.from({ length: range.e.c - range.s.c + 1 }, (_, index) =>
      cellText(cellAt(sheet, row, range.s.c + index)))
    const candidate = headerMapping(cells)
    if (!bestPartial || candidate.recognized > bestPartial.recognized) bestPartial = candidate
    if (mappingMissing(candidate).length === 0) {
      headerRow = row
      mapping = candidate
      break
    }
  }
  if (!hasAnyValue) throw new Error('题库表格为空')
  if (!mapping || headerRow < 0) {
    const missing = bestPartial && bestPartial.recognized > 0
      ? mappingMissing(bestPartial)
      : ['题型', '题干', '正确答案', '选项列']
    throw new Error(`缺少必填列：${missing.join('、')}`)
  }

  let skipped = 0
  const items: BankImportItem[] = []
  for (let row = headerRow + 1; row <= range.e.r; row++) {
    let rowHasValue = false
    let rowHasFormula = false
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cell = cellAt(sheet, row, col)
      if (cellHasValue(cell)) rowHasValue = true
      if (cellHasFormula(cell)) rowHasFormula = true
    }
    if (rowHasFormula) {
      skipped++
      continue
    }
    if (!rowHasValue) continue

    const qtype = parseQType(cellText(cellAt(sheet, row, mapping.qtypeCol!)))
    const stem = cellText(cellAt(sheet, row, mapping.stemCol!))
    const answerText = cellText(cellAt(sheet, row, mapping.answerCol!))
    let options: string[] = []
    if (mapping.optionColumns.length > 0) {
      const ordered = [...mapping.optionColumns].sort((a, b) => a.index - b.index || a.col - b.col)
      options = ordered
        .map(({ col }) => cellText(cellAt(sheet, row, col)))
        .filter(Boolean)
    } else if (mapping.combinedOptionCol !== undefined) {
      options = splitLines(cellText(cellAt(sheet, row, mapping.combinedOptionCol)))
    }
    const rawAnswers = splitLines(answerText)
    const answers = [...new Set(rawAnswers)]
    const courseText = mapping.courseCol === undefined ? '' : cellText(cellAt(sheet, row, mapping.courseCol))
    const courseNames = courseText
      .split(/[\r\n、]+/)
      .map((name) => name.trim())
      .filter(Boolean)
    const statusText = mapping.statusCol === undefined ? '' : cellText(cellAt(sheet, row, mapping.statusCol)).toLowerCase()
    const statusConflict = statusIsConflict(statusText)

    if (!qtype || !stem || options.length === 0 || answers.length === 0) {
      skipped++
      continue
    }
    if (!hasReadableQuestionText(stem, options) || !hasReadableQuestionText(stem, answers)) {
      skipped++
      continue
    }
    if (qtype === 'multiple' ? answers.length < 1 : answers.length !== 1) {
      skipped++
      continue
    }
    const normalizedOptions = options.map((option) => normalizeOption(option, qtype))
    const matchedAnswers = answers.map((answer) => matchOptionText(answer, normalizedOptions, qtype))
    if (matchedAnswers.some((answer) => answer === null)) {
      skipped++
      continue
    }
    items.push({
      qtype,
      stem,
      options,
      answer_texts: matchedAnswers as string[],
      course_names: courseNames,
      statusConflict,
    })
  }
  return { items, skipped }
}

export function prepareBankImport(items: BankImportItem[]): PreparedBankImport {
  let conflict = 0
  let duplicate = 0
  const groups = new Map<string, BankImportItem[]>()
  for (const item of items) {
    if (item.statusConflict) {
      conflict++
      continue
    }
    const hash = contentHash(item.qtype, item.stem, item.options)
    const group = groups.get(hash)
    if (group) group.push(item)
    else groups.set(hash, [item])
  }
  const prepared: BankImportItem[] = []
  for (const group of groups.values()) {
    const first = group[0]
    const sameAnswer = group.every((item) =>
      item.qtype === first.qtype && sameAnswerTexts(first.answer_texts, item.answer_texts, first.qtype))
    if (!sameAnswer) {
      conflict++
      continue
    }
    const courses: string[] = []
    for (const item of group) {
      for (const course of item.course_names) {
        const name = String(course || '').trim()
        if (name && !courses.includes(name)) courses.push(name)
      }
    }
    prepared.push({ ...first, course_names: courses, statusConflict: false })
    duplicate += group.length - 1
  }
  return { items: prepared, duplicate, conflict }
}

export async function runBankImport(
  items: BankImportItem[],
  deps: {
    upsert: (item: BankImportItem) => Promise<BankImportUpsertKind>
    verifyHashes: (hashes: string[]) => Promise<
      { ok: true; counts: Record<string, number> } |
      { ok: false; counts: Record<string, number>; error: string }
    >
  },
): Promise<BankImportRunResult> {
  const prepared = prepareBankImport(items)
  let added = 0
  let merged = 0
  let conflict = prepared.conflict
  let failed = 0
  const processed: { hash: string; kind: BankImportUpsertKind }[] = []
  for (const item of prepared.items) {
    const hash = contentHash(item.qtype, item.stem, item.options)
    const kind = await deps.upsert(item)
    if (kind === 'added') added++
    else if (kind === 'merged') merged++
    else if (kind === 'conflict') conflict++
    else failed++
    processed.push({ hash, kind })
  }
  let readbackConfirmed = true
  let readbackError: string | undefined
  if (processed.length) {
    const verification = await deps.verifyHashes(processed.map((entry) => entry.hash))
    if (!verification.ok) {
      readbackConfirmed = false
      readbackError = verification.error
    } else {
      const invalid = processed.find((entry) => {
        const count = verification.counts[entry.hash] || 0
        return count > 1 || (entry.kind !== 'failed' && count === 0)
      })
      if (invalid) {
        readbackConfirmed = false
        readbackError = '导入后回读发现重复或缺失题目'
      }
    }
  }
  return {
    added,
    merged,
    conflict,
    duplicate: prepared.duplicate,
    failed,
    readbackConfirmed,
    ...(readbackConfirmed ? {} : { readbackError: readbackError || '导入后回读未确认' }),
  }
}

export function bankImportItemsFromJson(items: Array<{
  qtype: QType
  stem: string
  options: string[]
  answer_texts: string[]
  course_name?: string
}>): BankImportItem[] {
  return items.map((item) => ({
    qtype: item.qtype,
    stem: item.stem,
    options: item.options,
    answer_texts: item.answer_texts,
    course_names: item.course_name ? [item.course_name] : [],
  }))
}

export function bankImportSummaryText(summary: {
  added: number
  merged: number
  conflict: number
  duplicate: number
  skipped: number
  failed: number
}): string {
  return `新增 ${summary.added}，合并 ${summary.merged}，冲突 ${summary.conflict}，重复 ${summary.duplicate}，跳过 ${summary.skipped}，失败 ${summary.failed}`
}
