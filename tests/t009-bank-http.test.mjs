import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { contentHash } from '../electron/core/hash.ts'

const state = {
  rows: [],
  requests: [],
  failGet: false,
  ignoreRange: false,
  sequence: 0,
}

function filterRows(search) {
  let list = [...state.rows]
  const hash = search.get('content_hash')
  if (hash?.startsWith('eq.')) list = list.filter((row) => row.content_hash === hash.slice(3))
  else if (hash?.startsWith('in.(') && hash.endsWith(')')) {
    const set = new Set(hash.slice(4, -1).split(',').filter(Boolean))
    list = list.filter((row) => set.has(row.content_hash))
  }
  const id = search.get('id')
  if (id?.startsWith('eq.')) list = list.filter((row) => row.id === id.slice(3))
  const order = search.get('order')
  if (order?.includes('updated_at.desc')) {
    list.sort((a, b) =>
      String(b.updated_at).localeCompare(String(a.updated_at)) ||
      (order.includes('id.desc') ? String(b.id).localeCompare(String(a.id)) : 0))
  }
  const limit = Number(search.get('limit') || 0)
  if (limit > 0) list = list.slice(0, limit)
  return list
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (!url.pathname.endsWith('/rest/v1/questions')) {
    res.writeHead(404)
    res.end()
    return
  }
  state.requests.push({ method: req.method, url: req.url, range: req.headers.range || '' })
  res.setHeader('content-type', 'application/json')
  const search = url.searchParams
  let body = ''
  for await (const chunk of req) body += chunk

  if (req.method === 'GET') {
    if (state.failGet) {
      res.writeHead(500)
      res.end('{"message":"controlled failure"}')
      return
    }
    let list = filterRows(search)
    const total = list.length
    const range = String(req.headers.range || '').match(/^(\d+)-(\d+)$/)
    if (range && !state.ignoreRange) list = list.slice(Number(range[1]), Number(range[2]) + 1)
    res.setHeader('content-range', `${range ? range[1] : 0}-${Number(range ? range[1] : 0) + Math.max(0, list.length - 1)}/${total}`)
    res.end(JSON.stringify(list))
    return
  }

  if (req.method === 'POST') {
    const payload = body ? JSON.parse(body) : {}
    const items = Array.isArray(payload) ? payload : [payload]
    const prefer = String(req.headers.prefer || '')
    const output = []
    for (const item of items) {
      const existing = state.rows.find((row) => row.content_hash === item.content_hash)
      if (existing) {
        if (prefer.includes('ignore-duplicates')) continue
        Object.assign(existing, item, { updated_at: new Date().toISOString() })
        output.push(existing)
        continue
      }
      const row = {
        id: `row-${++state.sequence}`,
        source: 'import',
        verified: false,
        conflict: false,
        updated_at: new Date().toISOString(),
        ...item,
      }
      state.rows.push(row)
      output.push(row)
    }
    res.writeHead(201)
    res.end(JSON.stringify(output))
    return
  }

  if (req.method === 'PATCH') {
    const patch = body ? JSON.parse(body) : {}
    const matches = filterRows(search)
    for (const row of matches) Object.assign(row, patch, { updated_at: new Date().toISOString() })
    res.end(JSON.stringify(matches))
    return
  }

  if (req.method === 'DELETE') {
    const matches = new Set(filterRows(search).map((row) => row.id))
    state.rows = state.rows.filter((row) => !matches.has(row.id))
    res.end(JSON.stringify(state.rows))
    return
  }

  res.writeHead(405)
  res.end()
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
globalThis.__t009BankUrl = `http://127.0.0.1:${server.address().port}`
globalThis.__t009PendingDeletes = []
globalThis.__t009ProtectedHashes = new Set()

const built = await build({
  entryPoints: ['electron/bank.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [{
    name: 't009-local-store',
    setup(plugin) {
      plugin.onResolve({ filter: /store$/ }, (args) => ({ path: args.path, namespace: 't009-store' }))
      plugin.onLoad({ filter: /.*/, namespace: 't009-store' }, () => ({
        contents: `
          export const getSettings = () => ({ supabase_url: globalThis.__t009BankUrl, supabase_anon: 'local-test' })
          export const getWriteback = () => globalThis.__t009PendingDeletes
          export const protectReferenceHash = (hash) => { globalThis.__t009ProtectedHashes.add(hash); return true }
          export const isReferenceHashProtected = (hash) => globalThis.__t009ProtectedHashes.has(hash)
        `,
        loader: 'js',
      }))
    },
  }],
})
const bank = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'))

function makeRow(index) {
  const stem = `T009-HTTP-题干-${index}`
  const options = [`选项甲-${index}`, `选项乙-${index}`]
  return {
    id: `seed-${index}`,
    qtype: 'single',
    stem,
    options,
    answer_texts: [options[0]],
    content_hash: contentHash('single', stem, options),
    course_names: [`课程-${index % 7}`],
    source: 'import',
    verified: false,
    conflict: false,
    updated_at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
  }
}

try {
  state.rows = Array.from({ length: 1205 }, (_, index) => makeRow(index))
  state.requests = []
  const exported = await bank.listAllQuestionsForExport()
  assert.equal(exported.ok, true)
  assert.equal(exported.rows.length, 1205)
  assert.equal(exported.rows[0].id, 'seed-1204', '导出应按 updated_at 倒序读取')
  const exportRequests = state.requests.filter((request) => request.method === 'GET')
  assert.equal(exportRequests.length, 2, '超过一千条必须分页读取全部题目')
  assert.deepEqual(exportRequests.map((request) => request.range), ['0-999', '1000-1999'])
  assert.ok(exportRequests.every((request) =>
    new URL(request.url, 'http://127.0.0.1').searchParams.get('order') === 'updated_at.desc,id.desc'),
  '导出分页必须用 updated_at 和 id 生成稳定顺序')

  state.ignoreRange = true
  const repeatedPage = await bank.listAllQuestionsForExport()
  assert.equal(repeatedPage.ok, false)
  assert.match(repeatedPage.error, /分页出现重复题目/)
  state.ignoreRange = false

  state.failGet = true
  const failed = await bank.listAllQuestionsForExport()
  assert.equal(failed.ok, false)
  assert.match(failed.error, /HTTP 500/)
  state.failGet = false

  const sample = state.rows.slice(0, 60)
  state.rows.push({ ...sample[0], id: 'seed-duplicate' })
  const verified = await bank.verifyHashesUnique(sample.map((row) => row.content_hash))
  assert.equal(verified.ok, true)
  assert.equal(verified.counts[sample[0].content_hash], 2, '回读应暴露重复 hash')
  assert.equal(verified.counts[sample[1].content_hash], 1)

  const verifiedRow = {
    ...makeRow(5000),
    id: 'seed-verified',
    verified: true,
    conflict: false,
    course_names: ['原课程'],
  }
  state.rows.push(verifiedRow)
  const conflicting = await bank.upsertQuestion({
    qtype: 'single',
    stem: verifiedRow.stem,
    options: verifiedRow.options,
    answer_texts: [verifiedRow.options[1]],
    course_name: '冲突课程',
    source: 'import',
    verified: false,
  })
  assert.equal(conflicting, 'conflict', '云端已验证答案不同必须走冲突保护')
  assert.deepEqual(verifiedRow.answer_texts, [verifiedRow.options[0]], '不得覆盖已验证答案')
  assert.equal(verifiedRow.conflict, true, '冲突题必须保持不可命中')

  const mergeRow = {
    ...makeRow(5001),
    id: 'seed-merge',
    verified: false,
    conflict: false,
    course_names: ['课程A'],
  }
  state.rows.push(mergeRow)
  const merged = await bank.upsertQuestion({
    qtype: 'single',
    stem: mergeRow.stem,
    options: mergeRow.options,
    answer_texts: mergeRow.answer_texts,
    course_name: '课程B',
    source: 'import',
    verified: false,
  })
  assert.equal(merged, 'merged')
  assert.deepEqual(mergeRow.course_names.sort(), ['课程A', '课程B'].sort())

  console.log(JSON.stringify({ ok: true, exportRows: 1205, pages: 2, failureClosed: true, duplicateReadback: true, cloudConflict: true, courseMerge: true }))
} finally {
  await new Promise((resolve) => server.close(resolve))
}
