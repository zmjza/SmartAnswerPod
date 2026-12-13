import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { NoqrAiClient } from '../electron/noqr/ai-client.ts'

const customSettings = {
  ai_provider: 'custom',
  siliconflow_key: '',
  custom_base_url: 'https://custom.example.com/v1',
  custom_api_key: 'custom-key',
  siliconflow_models: [],
  custom_models: ['m1', 'm2'],
}

async function loadOldAi() {
  const built = await build({
    entryPoints: ['electron/ai.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    plugins: [{
      name: 'local-settings',
      setup(plugin) {
        plugin.onResolve({ filter: /store$/ }, (args) => ({ path: args.path, namespace: 'local-store' }))
        plugin.onLoad({ filter: /.*/, namespace: 'local-store' }, () => ({
          contents: `export const getSettings=()=>(${JSON.stringify(customSettings)})`,
          loader: 'js',
        }))
      },
    }],
  })
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'))
}

test('T008 旧答题模式使用自定义地址和用户模型顺序降级', async () => {
  const ai = await loadOldAi()
  const originalFetch = globalThis.fetch
  const requests: { url: string; model: string }[] = []
  let call = 0
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || '{}'))
    requests.push({ url: String(url), model: String(body.model) })
    call++
    if (call === 1) return new Response('fail', { status: 500 })
    return Response.json({ choices: [{ message: { content: '{"option_texts":["甲"]}' } }] })
  }
  try {
    const result = await ai.askAi({ hash: 't008-old', qtype: 'single', stem: '测试', options: ['甲', '乙'] })
    assert.deepEqual(result.texts, ['甲'])
    assert.equal(result.model, 'm2')
    assert.equal(result.modelTotal, 2)
    assert.deepEqual(requests.map((item) => item.model), ['m1', 'm2'])
    assert.ok(requests.every((item) => item.url === 'https://custom.example.com/v1/chat/completions'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('T008 无码模式使用同一自定义配置并在失败后切换下一个模型', async () => {
  const requests: string[] = []
  let call = 0
  const client = new NoqrAiClient({
    providerConfig: () => ({ ok: true, config: { provider: 'custom', baseUrl: 'https://custom.example.com/v1', apiKey: 'custom-key', models: ['m1', 'm2'] } }),
    waitSlot: async () => {},
    fetchImpl: async (url, init) => {
      requests.push(String(url))
      const body = JSON.parse(String(init?.body || '{}'))
      requests.push(String(body.model))
      call++
      if (call === 1) return new Response('fail', { status: 500 })
      return Response.json({ choices: [{ message: { content: '{"option_texts":["甲"]}' } }] })
    },
  })
  const result = await client.answerQuestion({ qtype: 'single', stem: '测试', options: ['甲', '乙'] })
  assert.deepEqual(result.texts, ['甲'])
  assert.equal(result.model, 'm2')
  assert.equal(result.modelTotal, 2)
  assert.deepEqual(requests, [
    'https://custom.example.com/v1/chat/completions',
    'm1',
    'https://custom.example.com/v1/chat/completions',
    'm2',
  ])
})

test('T008 全部模型失败时 fail-closed 并保留当前模型总数', async () => {
  const client = new NoqrAiClient({
    providerConfig: () => ({ ok: true, config: { provider: 'custom', baseUrl: 'https://custom.example.com/v1', apiKey: 'custom-key', models: ['m1', 'm2'] } }),
    waitSlot: async () => {},
    fetchImpl: async () => new Response('fail', { status: 500 }),
  })
  const result = await client.answerQuestion({ qtype: 'single', stem: '测试', options: ['甲', '乙'] })
  assert.equal(result.texts, null)
  assert.equal(result.failed, true)
  assert.equal(result.modelTotal, 2)
  assert.equal(result.attempts.length, 2)
})
