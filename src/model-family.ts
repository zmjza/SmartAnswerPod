const FAMILY_RULES: Array<[RegExp, string]> = [
  [/deepseek/i, 'DeepSeek'],
  [/moonshot|kimi/i, 'Kimi'],
  [/qwen|qwq/i, 'Qwen'],
  [/glm|zhipu|z-ai|zai/i, 'GLM'],
  [/gpt|openai|\bo[1-4]\b/i, 'OpenAI'],
  [/claude|anthropic/i, 'Claude'],
  [/gemini|google/i, 'Gemini'],
  [/llama|meta/i, 'Llama'],
  [/mistral|mixtral/i, 'Mistral'],
  [/stepfun|step-/i, 'StepFun'],
  [/minimax|abab/i, 'MiniMax'],
  [/\byi\b|01-ai/i, 'Yi'],
  [/internlm/i, 'InternLM'],
  [/baichuan/i, 'Baichuan'],
  [/doubao|volc/i, '豆包'],
  [/ernie|wenxin/i, '文心'],
  [/hunyuan/i, '混元'],
  [/spark|iflytek/i, '星火'],
]

export const FAMILY_ORDER = [
  'DeepSeek', 'Kimi', 'Qwen', 'GLM', 'OpenAI', 'Claude', 'Gemini', 'Llama',
  'Mistral', 'StepFun', 'MiniMax', 'Yi', 'InternLM', 'Baichuan', '豆包', '文心',
  '混元', '星火', '其他',
]

export function modelFamily(model: string): string {
  const value = model.trim()
  for (const [pattern, family] of FAMILY_RULES) if (pattern.test(value)) return family
  const head = value.includes('/') ? value.slice(0, value.indexOf('/')) : value
  const fallback = head.replace(/[-_].*$/, '')
  return fallback && fallback.length <= 18 ? fallback : '其他'
}

export function groupModelsByFamily(models: string[]): Array<{ family: string; models: string[] }> {
  const groups = new Map<string, string[]>()
  for (const model of models) {
    const family = modelFamily(model)
    const list = groups.get(family) || []
    list.push(model)
    groups.set(family, list)
  }
  return [...groups.entries()]
    .sort(([left], [right]) => {
      const leftIndex = FAMILY_ORDER.indexOf(left)
      const rightIndex = FAMILY_ORDER.indexOf(right)
      if (leftIndex >= 0 || rightIndex >= 0) {
        return (leftIndex < 0 ? FAMILY_ORDER.length : leftIndex) - (rightIndex < 0 ? FAMILY_ORDER.length : rightIndex)
      }
      return left.localeCompare(right, 'zh-CN')
    })
    .map(([family, list]) => ({ family, models: list }))
}
