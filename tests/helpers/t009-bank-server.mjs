import { createServer } from 'node:http'

export async function startBankServer(initialRows = []) {
  const rows = new Map()
  const state = {
    requests: [],
    writes: 0,
    failNextPost: false,
    failReads: false,
  }
  let sequence = 0
  for (const item of initialRows) {
    const id = item.id || `seed-${++sequence}`
    rows.set(id, {
      source: 'import',
      verified: false,
      conflict: false,
      updated_at: new Date(1_700_000_000_000 + sequence * 1000).toISOString(),
      ...item,
      id,
    })
  }

  function filterRows(search) {
    let list = [...rows.values()]
    const hash = search.get('content_hash')
    if (hash?.startsWith('eq.')) list = list.filter((row) => row.content_hash === hash.slice(3))
    else if (hash?.startsWith('in.(') && hash.endsWith(')')) {
      const wanted = new Set(hash.slice(4, -1).split(',').filter(Boolean))
      list = list.filter((row) => wanted.has(row.content_hash))
    }
    const id = search.get('id')
    if (id?.startsWith('eq.')) list = list.filter((row) => row.id === id.slice(3))
    const filter = search.get('course_names')
    if (filter?.startsWith('cs.{') && filter.endsWith('}')) {
      const wanted = filter.slice(4, -1).trim()
      list = list.filter((row) => (row.course_names || []).some((name) => String(name).includes(wanted)))
    }
    const order = search.get('order')
    if (order?.includes('updated_at.desc')) {
      list.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    }
    const limit = Number(search.get('limit') || 0)
    if (limit > 0) list = list.slice(0, limit)
    return list
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname !== '/rest/v1/questions') {
      res.writeHead(404)
      res.end()
      return
    }
    state.requests.push({ method: req.method, url: req.url, range: req.headers.range || '' })
    res.setHeader('content-type', 'application/json')
    const search = url.searchParams
    let text = ''
    for await (const chunk of req) text += chunk

    if (req.method === 'GET') {
      if (state.failReads) {
        res.writeHead(503)
        res.end('{"message":"controlled read failure"}')
        return
      }
      let list = filterRows(search)
      const total = list.length
      const range = String(req.headers.range || '').match(/^(\d+)-(\d+)$/)
      if (range) list = list.slice(Number(range[1]), Number(range[2]) + 1)
      const start = range ? Number(range[1]) : 0
      res.setHeader('content-range', `${start}-${start + Math.max(0, list.length - 1)}/${total}`)
      res.end(JSON.stringify(list))
      return
    }

    if (req.method === 'POST') {
      if (state.failNextPost) {
        state.failNextPost = false
        res.writeHead(503)
        res.end('{"message":"controlled write failure"}')
        return
      }
      const payload = text ? JSON.parse(text) : {}
      const items = Array.isArray(payload) ? payload : [payload]
      const prefer = String(req.headers.prefer || '')
      const output = []
      state.writes++
      for (const item of items) {
        const existing = [...rows.values()].find((row) => row.content_hash === item.content_hash)
        if (existing) {
          if (prefer.includes('ignore-duplicates')) continue
          Object.assign(existing, item, { updated_at: new Date().toISOString() })
          output.push(existing)
          continue
        }
        const row = {
          id: `row-${++sequence}`,
          source: 'import',
          verified: false,
          conflict: false,
          updated_at: new Date().toISOString(),
          ...item,
        }
        rows.set(row.id, row)
        output.push(row)
      }
      res.writeHead(201)
      res.end(JSON.stringify(output))
      return
    }

    if (req.method === 'PATCH') {
      state.writes++
      const patch = text ? JSON.parse(text) : {}
      const matches = filterRows(search)
      for (const row of matches) Object.assign(row, patch, { updated_at: new Date().toISOString() })
      res.end(JSON.stringify(matches))
      return
    }

    if (req.method === 'DELETE') {
      state.writes++
      const matches = filterRows(search)
      const removedIds = new Set(matches.map((row) => row.id))
      for (const id of removedIds) rows.delete(id)
      res.end(JSON.stringify(matches))
      return
    }

    res.writeHead(405)
    res.end()
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    rows,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}
