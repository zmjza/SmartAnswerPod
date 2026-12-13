import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupModelsByFamily, modelFamily } from '../src/model-family.ts'

test('T008 模型按品牌归类', () => {
  assert.equal(modelFamily('deepseek-ai/DeepSeek-V4-Flash'), 'DeepSeek')
  assert.equal(modelFamily('moonshotai/Kimi-K2.7-Code'), 'Kimi')
  assert.equal(modelFamily('Qwen/Qwen3.8-27B'), 'Qwen')
  assert.equal(modelFamily('zai-org/GLM-5.3'), 'GLM')
  assert.equal(modelFamily('gpt-4o-mini'), 'OpenAI')
  assert.equal(modelFamily('o3-mini'), 'OpenAI')
  assert.equal(modelFamily('claude-3-5-sonnet'), 'Claude')
  assert.equal(modelFamily('gemini-2.5-pro'), 'Gemini')
  assert.equal(modelFamily('stepfun-ai/Step-3.5-Flash'), 'StepFun')
})

test('T008 模型分组保持品牌顺序并保留组内模型顺序', () => {
  const groups = groupModelsByFamily([
    'gpt-4o-mini',
    'deepseek-ai/DeepSeek-V4-Pro',
    'deepseek-ai/DeepSeek-V4-Flash',
    'moonshotai/Kimi-K2.7-Code',
  ])
  assert.deepEqual(groups.map((group) => group.family), ['DeepSeek', 'Kimi', 'OpenAI'])
  assert.deepEqual(groups[0].models, ['deepseek-ai/DeepSeek-V4-Pro', 'deepseek-ai/DeepSeek-V4-Flash'])
})

test('T008 未知模型归入其他，空清单返回空分组', () => {
  assert.equal(modelFamily('totally-unknown-model'), 'totally')
  assert.equal(modelFamily('---'), '其他')
  assert.deepEqual(groupModelsByFamily([]), [])
})
