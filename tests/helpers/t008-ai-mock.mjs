import { createServer } from 'node:http'

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function startMockAiServer(options = {}) {
  const apiKey = options.apiKey || 'mock-key'
  const models = options.models || ['mock-alpha', 'mock-beta', 'mock-gamma']
  const failModels = new Set(options.failModels || [])
  const requests = []
  const server = createServer(async (req, res) => {
    const auth = req.headers.authorization || ''
    if (auth !== `Bearer ${apiKey}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'unauthorized' }))
      return
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ object: 'list', data: models.map((id) => ({ id, object: 'model' })) }))
      return
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      const body = JSON.parse(await readBody(req) || '{}')
      requests.push({
        model: body.model,
        messages: body.messages,
        temperature: body.temperature,
      })
      if (failModels.has(body.model)) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'mock model failed' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        choices: [{ message: { content: options.content || 'OK' } }],
      }))
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'not found' }))
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const origin = `http://127.0.0.1:${address.port}`
  return {
    origin,
    apiKey,
    models,
    requests,
    failModels,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}
