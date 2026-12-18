import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateRawSync } from 'node:zlib'
import * as XLSX from 'xlsx'
import {
  buildBankWorkbook,
  buildBankXlsx,
  parseBankXlsx,
  prepareBankImport,
  type BankImportItem,
  type BankXlsxRow,
} from '../electron/core/bank-xlsx.ts'
import { runBankImport } from '../electron/core/bank-xlsx.ts'

const baseRows: BankXlsxRow[] = [
  {
    qtype: 'single',
    stem: '=1+1 作为题干文本，不能被当成公式',
    options: ['=CMD() 作为选项文本', '乙', '丙', '丁', '戊', '己'],
    answer_texts: ['丙'],
    course_names: ['课程甲', '课程乙'],
    conflict: false,
  },
  {
    qtype: 'multiple',
    stem: '多选题题干',
    options: ['甲', '乙', '丙', '丁'],
    answer_texts: ['甲', '丁'],
    course_names: ['课程甲'],
    conflict: true,
  },
  {
    qtype: 'judge',
    stem: '判断题题干',
    options: ['正确', '错误'],
    answer_texts: ['正确'],
    course_names: [],
    conflict: false,
  },
]

function workbookBuffer(matrix: unknown[][], sheetName = '题库', mutate?: (ws: XLSX.WorkSheet) => void) {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(matrix)
  mutate?.(ws)
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

function readZipEntry(buffer: Buffer, target: string): string {
  let eocd = -1
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65557); index--) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index
      break
    }
  }
  assert.ok(eocd >= 0, '导出文件不是合法 ZIP')
  const total = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  for (let index = 0; index < total; index++) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50)
    const method = buffer.readUInt16LE(offset + 10)
    const size = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    if (name === target) {
      const localName = buffer.readUInt16LE(localOffset + 26)
      const localExtra = buffer.readUInt16LE(localOffset + 28)
      const start = localOffset + 30 + localName + localExtra
      const raw = buffer.subarray(start, start + size)
      return (method === 8 ? inflateRawSync(raw) : raw).toString('utf8')
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`缺少 ZIP 条目：${target}`)
}

test('T009-X01 导出工作簿包含可读中文表头、分列选项、正文答案、课程、状态和说明表', () => {
  const wb = buildBankWorkbook(baseRows)
  assert.deepEqual(wb.SheetNames, ['题库', '说明'])
  const sheet = wb.Sheets['题库']
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false }) as string[][]
  assert.deepEqual(matrix[0], [
    '序号', '题型', '题干', '选项A', '选项B', '选项C', '选项D', '选项E', '选项F',
    '正确答案', '所属课程', '状态',
  ])
  assert.deepEqual(matrix[1], [
    '1', '单选', baseRows[0].stem, ...baseRows[0].options, '丙', '课程甲、课程乙', '正常',
  ])
  assert.equal(matrix[2][1], '多选')
  assert.equal(matrix[2][9], '甲\n丁')
  assert.equal(matrix[2][11], '冲突')
  assert.equal(matrix[3][1], '判断')
  assert.equal(matrix[3][9], '正确')
  assert.ok(Array.isArray(sheet['!cols']), '缺少列宽设置')
  assert.equal(sheet['!cols']!.length, matrix[0].length)
  assert.ok(sheet['!cols']!.every((col) => Number(col?.wch || 0) > 0), '列宽必须全部可读且大于 0')
  assert.ok((sheet['!cols']![2]?.wch || 0) >= 40, '题干列过窄')
  assert.deepEqual(sheet['!autofilter'], { ref: 'A1:L4' })
  assert.equal(sheet['C2'].t, 's')
  assert.equal(sheet['C2'].f, undefined)
  assert.equal(sheet['D2'].t, 's')
  assert.equal(sheet['D2'].f, undefined)
  assert.equal(sheet['A1'].s?.alignment?.wrapText, true)
  assert.equal(sheet['A2'].s?.alignment?.wrapText, true)
  assert.equal(sheet['A1'].s?.font?.bold, true)
  const info = XLSX.utils.sheet_to_csv(wb.Sheets['说明'])
  assert.match(info, /选项A/)
  assert.match(info, /冲突/)
  assert.match(info, /跳过/)
  assert.match(info, /换行/)
})

test('T009-X02 导出文件回读保持文本安全与可读样式', () => {
  const buffer = buildBankXlsx(baseRows)
  const wb = XLSX.read(buffer, { type: 'buffer', cellFormula: true, cellStyles: true })
  assert.deepEqual(wb.SheetNames, ['题库', '说明'])
  const sheet = wb.Sheets['题库']
  assert.equal(sheet['C2'].t, 's')
  assert.equal(sheet['C2'].v, baseRows[0].stem)
  assert.equal(sheet['C2'].f, undefined)
  assert.equal(sheet['D2'].t, 's')
  assert.equal(sheet['D2'].v, baseRows[0].options[0])
  assert.equal(sheet['D2'].f, undefined)
  assert.ok(Array.isArray(sheet['!cols']), '回读后列宽丢失')
  assert.deepEqual(sheet['!autofilter'], { ref: 'A1:L4' })
  const styles = readZipEntry(buffer, 'xl/styles.xml')
  assert.match(styles, /<b\/>/, '表头没有加粗字体')
  assert.match(styles, /wrapText="1"/, '没有开启自动换行')
  assert.match(styles, /patternFill patternType="solid"/, '表头没有底色')
  assert.ok(Number(styles.match(/<cellXfs count="(\d+)"/)?.[1] || 0) >= 3, '单元格样式数量未增加')
  const sheetXml = readZipEntry(buffer, 'xl/worksheets/sheet1.xml')
  assert.match(sheetXml, /<c r="A1"[^>]* s="2"/, '表头未应用表头样式')
  assert.match(sheetXml, /<c r="A2"[^>]* s="1"/, '数据行未应用自动换行样式')
})

test('T009-X03 导出文件可直接回导，冲突状态被保留用于导入跳过', () => {
  const parsed = parseBankXlsx(buildBankXlsx(baseRows))
  assert.equal(parsed.skipped, 0)
  assert.equal(parsed.items.length, 3)
  assert.deepEqual(parsed.items[0], {
    qtype: 'single',
    stem: baseRows[0].stem,
    options: baseRows[0].options,
    answer_texts: ['丙'],
    course_names: ['课程甲', '课程乙'],
    statusConflict: false,
  })
  assert.equal(parsed.items[1].qtype, 'multiple')
  assert.deepEqual(parsed.items[1].answer_texts, ['甲', '丁'])
  assert.equal(parsed.items[1].statusConflict, true)
  assert.deepEqual(parsed.items[2].options, ['正确', '错误'])
  const prepared = prepareBankImport(parsed.items)
  assert.equal(prepared.items.length, 2)
  assert.equal(prepared.conflict, 1)
})

test('T009-X04 兼容中文别名、单列选项、换行答案与多课程，非法行跳过', () => {
  const buffer = workbookBuffer([
    ['类型', '题目', '选项', '正确答案', '课程', '状态'],
    ['单选题', '同一题干', '甲\n乙', '甲', '课程甲、课程乙', '正常'],
    ['多选', '多选题', 'A. 甲\nB. 乙\nC. 丙', '甲\n丙', '课程甲', '正常'],
    ['填空', '非法题型', '甲\n乙', '甲', '', '正常'],
    ['单选', '缺答案', '甲\n乙', '', '', '正常'],
    ['单选', '答案不在选项', '甲\n乙', '丙', '', '正常'],
    ['单选', `损坏${String.fromCodePoint(0xfffd)}题干`, '甲\n乙', '甲', '', '正常'],
    ['单选', '冲突状态题', '甲\n乙', '甲', '', '冲突'],
    ['单选', '无冲突状态题', '甲\n乙', '甲', '', '无冲突'],
    ['单选', '是否冲突是', '甲\n乙', '甲', '', '是'],
  ])
  const parsed = parseBankXlsx(buffer)
  assert.equal(parsed.items.length, 5)
  assert.equal(parsed.skipped, 4)
  assert.deepEqual(parsed.items[0], {
    qtype: 'single',
    stem: '同一题干',
    options: ['甲', '乙'],
    answer_texts: ['甲'],
    course_names: ['课程甲', '课程乙'],
    statusConflict: false,
  })
  assert.deepEqual(parsed.items[1].answer_texts, ['甲', '丙'])
  assert.deepEqual(parsed.items[1].options, ['A. 甲', 'B. 乙', 'C. 丙'])
  assert.equal(parsed.items[2].statusConflict, true)
  assert.equal(parsed.items[3].statusConflict, false)
  assert.equal(parsed.items[4].statusConflict, true)
})

test('T009-X05 公式单元格整行跳过，空表和缺少必填列明确报错', () => {
  const formula = workbookBuffer([
    ['题型', '题干', '选项A', '选项B', '正确答案', '所属课程', '状态'],
    ['单选', '正常题', '甲', '乙', '甲', '课程甲', '正常'],
    ['单选', '公式题', '甲', '乙', '甲', '课程甲', '正常'],
  ], '题库', (ws) => {
    ws['D3'] = { t: 'n', v: 2, f: '1+1' }
  })
  const parsedFormula = parseBankXlsx(formula)
  assert.equal(parsedFormula.items.length, 1)
  assert.equal(parsedFormula.items[0].stem, '正常题')
  assert.equal(parsedFormula.skipped, 1)
  assert.throws(() => parseBankXlsx(workbookBuffer([
    ['题干', '答案'],
    ['没有题型和选项', '甲'],
  ])), /缺少必填列/)
  assert.throws(() => parseBankXlsx(workbookBuffer([], '题库')), /为空/)
})

test('T009-X06 文件内同题同答案合并课程计重复，同题不同答案与冲突状态不写入', () => {
  const items: BankImportItem[] = [
    { qtype: 'single', stem: '去重题', options: ['甲', '乙'], answer_texts: ['甲'], course_names: ['课程A'] },
    { qtype: 'single', stem: '去重题', options: ['乙', '甲'], answer_texts: ['甲'], course_names: ['课程B'] },
    { qtype: 'single', stem: '冲突题', options: ['甲', '乙'], answer_texts: ['甲'], course_names: ['课程A'] },
    { qtype: 'single', stem: '冲突题', options: ['甲', '乙'], answer_texts: ['乙'], course_names: ['课程B'] },
    { qtype: 'single', stem: '状态冲突题', options: ['甲', '乙'], answer_texts: ['甲'], course_names: [], statusConflict: true },
    { qtype: 'judge', stem: '独立题', options: ['正确', '错误'], answer_texts: ['正确'], course_names: ['课程C'] },
  ]
  const prepared = prepareBankImport(items)
  assert.equal(prepared.items.length, 2)
  assert.equal(prepared.duplicate, 1)
  assert.equal(prepared.conflict, 2)
  assert.deepEqual(prepared.items[0].course_names, ['课程A', '课程B'])
  assert.equal(prepared.items.some((item) => item.stem === '冲突题'), false)
  assert.equal(prepared.items.some((item) => item.stem === '状态冲突题'), false)
})

test('T009-X07 导入核心先预去重再写入，并对回读唯一性负责', async () => {
  const items: BankImportItem[] = [
    { qtype: 'single', stem: '核心题', options: ['甲', '乙'], answer_texts: ['甲'], course_names: ['课程A'] },
    { qtype: 'single', stem: '核心题', options: ['乙', '甲'], answer_texts: ['甲'], course_names: ['课程B'] },
    { qtype: 'single', stem: '核心冲突', options: ['甲', '乙'], answer_texts: ['甲'], course_names: [] },
    { qtype: 'single', stem: '核心冲突', options: ['甲', '乙'], answer_texts: ['乙'], course_names: [] },
    { qtype: 'judge', stem: '核心判断', options: ['正确', '错误'], answer_texts: ['正确'], course_names: [] },
  ]
  const written: BankImportItem[] = []
  const result = await runBankImport(items, {
    upsert: async (item) => {
      written.push(item)
      return 'added'
    },
    verifyHashes: async (hashes) => {
      assert.equal(hashes.length, 2)
      return { ok: true, counts: Object.fromEntries(hashes.map((hash) => [hash, 1])) }
    },
  })
  assert.equal(result.added, 2)
  assert.equal(result.duplicate, 1)
  assert.equal(result.conflict, 1)
  assert.equal(result.failed, 0)
  assert.equal(written.length, 2)
  assert.deepEqual(written[0].course_names, ['课程A', '课程B'])
  assert.equal(result.readbackConfirmed, true)

  const missing = await runBankImport([items[0]], {
    upsert: async () => 'merged',
    verifyHashes: async () => ({ ok: true, counts: {} }),
  })
  assert.equal(missing.readbackConfirmed, false)
  assert.match(missing.readbackError || '', /缺失|重复/)

  const duplicate = await runBankImport([items[0]], {
    upsert: async () => 'merged',
    verifyHashes: async (hashes) => ({ ok: true, counts: { [hashes[0]]: 2 } }),
  })
  assert.equal(duplicate.readbackConfirmed, false)
})
