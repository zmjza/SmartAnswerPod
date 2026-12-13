import { AI_MODELS } from './ai-parse.ts'

export type AiProvider = 'siliconflow' | 'custom'

export type AiProviderSettings = {
  ai_provider?: AiProvider
  siliconflow_key?: string
  custom_base_url?: string
  custom_api_key?: string
  siliconflow_models?: string[]
  custom_models?: string[]
}

export type AiProviderConfig = {
  provider: AiProvider
  baseUrl: string
  apiKey: string
  models: string[]
}

export type AiEndpoint = {
  provider: AiProvider
  baseUrl: string
  apiKey: string
}

export const SILICONFLOW_BASE_URL = 'https://api.siliconflow.cn/v1'

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function sanitizeModelList(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const models: string[] = []
  for (const item of input) {
    const model = clean(item)
    if (!model || seen.has(model)) continue
    seen.add(model)
    models.push(model)
  }
  return models
}

export function normalizeAiBaseUrl(raw: string): { ok: true; baseUrl: string } | { ok: false; error: string } {
  const value = clean(raw)
  if (!value) return { ok: false, error: '请填写 API 地址' }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return { ok: false, error: 'API 地址格式不正确' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'API 地址只支持 http 或 https' }
  }
  if (parsed.username || parsed.password) return { ok: false, error: 'API 地址不能包含账号密码' }
  if (parsed.search) return { ok: false, error: 'API 地址不能包含查询参数' }
  if (parsed.hash) return { ok: false, error: 'API 地址不能包含片段标识' }

  let pathname = parsed.pathname.replace(/\/+$/, '')
  pathname = pathname.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '')
  pathname = pathname.replace(/\/+$/, '')
  if (!pathname || pathname === '/') pathname = '/v1'
  return { ok: true, baseUrl: `${parsed.origin}${pathname}` }
}

export function buildModelsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/models`
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`
}

export function resolveAiProviderConfig(settings: AiProviderSettings): { ok: true; config: AiProviderConfig } | { ok: false; error: string } {
  const provider: AiProvider = settings.ai_provider === 'custom' ? 'custom' : 'siliconflow'
  if (provider === 'siliconflow') {
    const apiKey = clean(settings.siliconflow_key)
    if (!apiKey) return { ok: false, error: '未配置硅基流动 API Key' }
    const selected = sanitizeModelList(settings.siliconflow_models)
    return {
      ok: true,
      config: {
        provider,
        baseUrl: SILICONFLOW_BASE_URL,
        apiKey,
        models: selected.length ? selected : [...AI_MODELS],
      },
    }
  }

  const base = normalizeAiBaseUrl(clean(settings.custom_base_url))
  if (!base.ok) return base
  const apiKey = clean(settings.custom_api_key)
  if (!apiKey) return { ok: false, error: '未配置自定义 API Key' }
  const models = sanitizeModelList(settings.custom_models)
  if (!models.length) return { ok: false, error: '请先获取并选择至少一个模型' }
  return { ok: true, config: { provider, baseUrl: base.baseUrl, apiKey, models } }
}

export function resolveAiEndpoint(
  input: { provider?: AiProvider; baseUrl?: string; apiKey?: string },
  saved: AiProviderSettings,
): { ok: true; endpoint: AiEndpoint } | { ok: false; error: string } {
  const provider: AiProvider = input.provider === 'custom' || input.provider === 'siliconflow'
    ? input.provider
    : (saved.ai_provider === 'custom' ? 'custom' : 'siliconflow')
  if (provider === 'siliconflow') {
    const apiKey = clean(input.apiKey) || clean(saved.siliconflow_key)
    if (!apiKey) return { ok: false, error: '未配置硅基流动 API Key' }
    return { ok: true, endpoint: { provider, baseUrl: SILICONFLOW_BASE_URL, apiKey } }
  }
  const base = normalizeAiBaseUrl(clean(input.baseUrl) || clean(saved.custom_base_url))
  if (!base.ok) return base
  const apiKey = clean(input.apiKey) || clean(saved.custom_api_key)
  if (!apiKey) return { ok: false, error: '未配置自定义 API Key' }
  return { ok: true, endpoint: { provider, baseUrl: base.baseUrl, apiKey } }
}

export function parseModelListPayload(payload: unknown): string[] {
  const collect = (items: unknown): string[] => {
    if (!Array.isArray(items)) return []
    const models: string[] = []
    for (const item of items) {
      if (typeof item === 'string') {
        models.push(item)
        continue
      }
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const id = clean(record.id)
      const name = clean(record.name)
      const model = clean(record.model)
      if (id) models.push(id)
      else if (name) models.push(name)
      else if (model) models.push(model)
    }
    return models
  }

  if (Array.isArray(payload)) return sanitizeModelList(collect(payload)).sort((a, b) => a.localeCompare(b))
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  const data = collect(record.data)
  if (data.length) return sanitizeModelList(data).sort((a, b) => a.localeCompare(b))
  const models = collect(record.models)
  if (models.length) return sanitizeModelList(models).sort((a, b) => a.localeCompare(b))
  const result = record.result
  if (result && typeof result === 'object') {
    const resultRecord = result as Record<string, unknown>
    const resultData = collect(resultRecord.data)
    if (resultData.length) return sanitizeModelList(resultData).sort((a, b) => a.localeCompare(b))
  }
  return []
}

function modelFetchError(status: number): string {
  if (status === 401 || status === 403) return 'API Key 无效或无权限'
  if (status === 404) return '模型列表地址不存在，请检查 API 地址'
  if (status === 429) return '请求过于频繁，请稍后重试'
  if (status >= 500) return '模型服务端错误'
  return `获取模型失败（HTTP ${status}）`
}

export async function fetchProviderModels(
  endpoint: Pick<AiEndpoint, 'baseUrl' | 'apiKey'>,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ ok: true; models: string[] } | { ok: false; error: string; status?: number }> {
  const fetchImpl = options.fetchImpl || fetch
  const timeoutMs = options.timeoutMs ?? 15_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(buildModelsUrl(endpoint.baseUrl), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${endpoint.apiKey}`,
        Accept: 'application/json',
      },
    })
    if (!response.ok) {
      return { ok: false, error: modelFetchError(response.status), status: response.status }
    }
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return { ok: false, error: '模型列表格式错误' }
    }
    const models = parseModelListPayload(payload)
    if (!models.length) return { ok: false, error: '未获取到模型' }
    return { ok: true, models }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return { ok: false, error: '获取模型超时' }
    return { ok: false, error: '获取模型网络失败' }
  } finally {
    clearTimeout(timer)
  }
}
