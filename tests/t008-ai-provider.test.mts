import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildChatCompletionsUrl,
  buildModelsUrl,
  fetchProviderModels,
  normalizeAiBaseUrl,
  parseModelListPayload,
  resolveAiProviderConfig,
  sanitizeModelList,
} from '../electron/core/ai-provider.ts'
import { AI_MODELS } from '../electron/core/ai-parse.ts'

const baseSettings = {
  ai_provider: 'siliconflow' as const,
  siliconflow_key: 'sf-key',
  custom_base_url: '',
  custom_api_key: '',
  siliconflow_models: [] as string[],
  custom_models: [] as string[],
}

test('T008 地址规范化兼容 /v1、完整端点、尾斜杠和自动补 v1', () => {
  assert.deepEqual(normalizeAiBaseUrl(' https://api.example.com/v1/ '), {
    ok: true,
    baseUrl: 'https://api.example.com/v1',
  })
  assert.deepEqual(normalizeAiBaseUrl('https://api.example.com/v1/chat/completions'), {
    ok: true,
    baseUrl: 'https://api.example.com/v1',
  })
  assert.deepEqual(normalizeAiBaseUrl('https://api.example.com/v1/models'), {
    ok: true,
    baseUrl: 'https://api.example.com/v1',
  })
  assert.deepEqual(normalizeAiBaseUrl('https://api.example.com'), {
    ok: true,
    baseUrl: 'https://api.example.com/v1',
  })
  assert.equal(normalizeAiBaseUrl('api.example.com/v1').ok, false)
  assert.equal(normalizeAiBaseUrl('ftp://api.example.com/v1').ok, false)
  assert.equal(normalizeAiBaseUrl('https://user:pass@api.example.com/v1').ok, false)
  assert.equal(normalizeAiBaseUrl('https://api.example.com/v1?token=x').ok, false)
})

test('T008 硅基流动默认模型与自定义模型解析', () => {
  const silicon = resolveAiProviderConfig(baseSettings)
  assert.equal(silicon.ok, true)
  if (silicon.ok) {
    assert.equal(silicon.config.provider, 'siliconflow')
    assert.equal(silicon.config.baseUrl, 'https://api.siliconflow.cn/v1')
    assert.deepEqual(silicon.config.models, [...AI_MODELS])
  }

  const siliconSelected = resolveAiProviderConfig({
    ...baseSettings,
    siliconflow_models: ['model-b', 'model-a', 'model-b'],
  })
  assert.equal(siliconSelected.ok, true)
  if (siliconSelected.ok) assert.deepEqual(siliconSelected.config.models, ['model-b', 'model-a'])

  const custom = resolveAiProviderConfig({
    ...baseSettings,
    ai_provider: 'custom',
    custom_base_url: 'https://custom.example.com/v1',
    custom_api_key: 'custom-key',
    custom_models: ['custom-b', 'custom-a'],
  })
  assert.equal(custom.ok, true)
  if (custom.ok) {
    assert.equal(custom.config.provider, 'custom')
    assert.equal(custom.config.baseUrl, 'https://custom.example.com/v1')
    assert.deepEqual(custom.config.models, ['custom-b', 'custom-a'])
  }
})

test('T008 自定义缺少 Key/模型或地址非法时 fail-closed', () => {
  const noKey = resolveAiProviderConfig({
    ...baseSettings,
    ai_provider: 'custom',
    custom_base_url: 'https://custom.example.com/v1',
    custom_models: ['m1'],
  })
  assert.equal(noKey.ok, false)

  const noModels = resolveAiProviderConfig({
    ...baseSettings,
    ai_provider: 'custom',
    custom_base_url: 'https://custom.example.com/v1',
    custom_api_key: 'key',
  })
  assert.equal(noModels.ok, false)

  const badUrl = resolveAiProviderConfig({
    ...baseSettings,
    ai_provider: 'custom',
    custom_base_url: 'ftp://custom.example.com',
    custom_api_key: 'key',
    custom_models: ['m1'],
  })
  assert.equal(badUrl.ok, false)
})

test('T008 模型清单去重、去空白并过滤空值', () => {
  assert.deepEqual(sanitizeModelList([' b ', 'a', '', 'b', '  ']), ['b', 'a'])
  assert.deepEqual(sanitizeModelList(undefined), [])
  assert.deepEqual(sanitizeModelList(['   ']), [])
})

test('T008 模型列表兼容 OpenAI data/models/数组三种响应', () => {
  assert.deepEqual(parseModelListPayload({ data: [{ id: 'b' }, { id: 'a' }, { id: 'b' }] }), ['a', 'b'])
  assert.deepEqual(parseModelListPayload({ models: [{ name: 'x' }, { name: 'y' }] }), ['x', 'y'])
  assert.deepEqual(parseModelListPayload(['z', 'y', 'z']), ['y', 'z'])
  assert.deepEqual(parseModelListPayload({ data: [] }), [])
})

test('T008 获取模型成功、鉴权失败、空列表和超时', async () => {
  const success = await fetchProviderModels(
    { baseUrl: 'https://custom.example.com/v1', apiKey: 'key' },
    {
      fetchImpl: async () => Response.json({ data: [{ id: 'm2' }, { id: 'm1' }] }),
      timeoutMs: 100,
    },
  )
  assert.equal(success.ok, true)
  if (success.ok) assert.deepEqual(success.models, ['m1', 'm2'])

  const unauthorized = await fetchProviderModels(
    { baseUrl: 'https://custom.example.com/v1', apiKey: 'key' },
    { fetchImpl: async () => new Response('no', { status: 401 }), timeoutMs: 100 },
  )
  assert.equal(unauthorized.ok, false)
  if (!unauthorized.ok) assert.match(unauthorized.error, /鉴权|Key/)

  const empty = await fetchProviderModels(
    { baseUrl: 'https://custom.example.com/v1', apiKey: 'key' },
    { fetchImpl: async () => Response.json({ data: [] }), timeoutMs: 100 },
  )
  assert.equal(empty.ok, false)

  const timeout = await fetchProviderModels(
    { baseUrl: 'https://custom.example.com/v1', apiKey: 'key' },
    {
      timeoutMs: 20,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }),
    },
  )
  assert.equal(timeout.ok, false)
  if (!timeout.ok) assert.match(timeout.error, /超时/)
})

test('T008 对话与模型地址从统一 base URL 拼接', () => {
  assert.equal(buildModelsUrl('https://api.example.com/v1'), 'https://api.example.com/v1/models')
  assert.equal(buildChatCompletionsUrl('https://api.example.com/v1'), 'https://api.example.com/v1/chat/completions')
})
