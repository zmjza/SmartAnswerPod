<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { PageId } from '../types/shell'
import { useKaida } from '../useKaida'
import { connectivitySummary as summarizeConnectivity } from '../../electron/core/connectivity'
import { version as appVersion } from '../../package.json'
import { notify } from '../notifications'
import { groupModelsByFamily, modelFamily } from '../model-family'

type AiProvider = 'siliconflow' | 'custom'
type ConnectivityRow = { model: string; ok: boolean; status: string; elapsedMs: number; reason?: string; httpStatus?: number }
type SettingsPayload = Record<string, unknown> & {
  ai_provider?: AiProvider
  siliconflow_key_hint?: string
  siliconflow_key_saved?: boolean
  custom_base_url?: string
  custom_api_key_hint?: string
  custom_api_key_saved?: boolean
  siliconflow_models?: string[]
  custom_models?: string[]
  siliconflow_default_models?: string[]
  account_parallel?: number
  course_parallel?: number
  browser_visible_default?: boolean
  log_enabled?: boolean
}

const emit = defineEmits<{ go: [PageId] }>()
function go(id: PageId) {
  emit('go', id)
}

const aiProvider = ref<AiProvider>('siliconflow')
const siliconKey = ref('')
const siliconKeySaved = ref(false)
const siliconKeyHint = ref('')
const siliconKeyDirty = ref(false)
const siliconVisible = ref(false)
const customBaseUrl = ref('')
const customKey = ref('')
const customKeySaved = ref(false)
const customKeyHint = ref('')
const customKeyDirty = ref(false)
const customVisible = ref(false)
const siliconModels = ref<string[]>([])
const customModels = ref<string[]>([])
const defaultModels = ref<string[]>([])
const siliconUsesDefault = ref(true)
const siliconModelsTouched = ref(false)
const modelsExpanded = ref(false)

const modelsOpen = ref(false)
const modelsLoading = ref(false)
const modelsError = ref('')
const modelCatalog = ref<string[]>([])
const modelSearch = ref('')
const modelSelection = ref<string[]>([])
const draggedModel = ref('')
const dragOverModel = ref('')

const accountN = ref(2)
const courseN = ref(2)
const browserOn = ref(false)
const logOn = ref(true)
const saved = ref(true)
const encryptFail = ref('')
const validateFail = ref('')
const statusText = ref('已加载本机配置')
const testing = ref(false)
const connectivityOpen = ref(false)
const connectivitySummary = ref('等待检测')
const connectivityTestedAt = ref('')
const connectivityResults = ref<ConnectivityRow[]>([])
const retestingModel = ref('')

const { snap } = useKaida()
const machine = computed(() => snap.value?.machine || {
  cpu: '--',
  memory: '--',
  app: '--',
  browsers: 0,
  pressure: '等待主进程',
  recommendedAccount: 1,
  recommendedCourse: 1,
  browserAverage: '--',
  recommendationSampled: false,
})
const running = computed(() => Boolean(snap.value?.running))
const aboveRecommendation = computed(() => accountN.value > machine.value.recommendedAccount || courseN.value > machine.value.recommendedCourse)
const activeModels = computed(() => aiProvider.value === 'siliconflow' ? siliconModels.value : customModels.value)
const activeProviderLabel = computed(() => aiProvider.value === 'siliconflow' ? '硅基流动' : '自定义接口')
const activeModelSummary = computed(() => {
  if (!activeModels.value.length) return '尚未选择模型'
  return siliconUsesDefault.value && aiProvider.value === 'siliconflow'
    ? `默认 ${activeModels.value.length} 个`
    : `已选 ${activeModels.value.length} 个`
})
const activeKeySaved = computed(() => aiProvider.value === 'siliconflow' ? siliconKeySaved.value : customKeySaved.value)
const visibleSelectedModels = computed(() => modelsExpanded.value ? activeModels.value : activeModels.value.slice(0, 6))
const filteredCatalog = computed(() => {
  const query = modelSearch.value.trim().toLowerCase()
  const catalog = modelCatalog.value.filter((model) => !query || model.toLowerCase().includes(query))
  const missing = query ? [] : modelSelection.value.filter((model) => !catalog.includes(model))
  return [...catalog, ...missing]
})
const groupedCatalog = computed(() => groupModelsByFamily(filteredCatalog.value))

function clamp(n: number) {
  return Math.min(8, Math.max(1, n))
}
function decAccount() {
  accountN.value = clamp(accountN.value - 1)
}
function incAccount() {
  accountN.value = clamp(accountN.value + 1)
}
function decCourse() {
  courseN.value = clamp(courseN.value - 1)
}
function incCourse() {
  courseN.value = clamp(courseN.value + 1)
}

function applySettings(payload: SettingsPayload) {
  aiProvider.value = payload.ai_provider === 'custom' ? 'custom' : 'siliconflow'
  siliconKeySaved.value = Boolean(payload.siliconflow_key_saved)
  siliconKeyHint.value = String(payload.siliconflow_key_hint || '')
  customKeySaved.value = Boolean(payload.custom_api_key_saved)
  customKeyHint.value = String(payload.custom_api_key_hint || '')
  customBaseUrl.value = String(payload.custom_base_url || '')
  defaultModels.value = Array.isArray(payload.siliconflow_default_models) ? [...payload.siliconflow_default_models] : []
  const storedSilicon = Array.isArray(payload.siliconflow_models) ? [...payload.siliconflow_models] : []
  siliconUsesDefault.value = storedSilicon.length === 0
  siliconModels.value = storedSilicon.length ? storedSilicon : [...defaultModels.value]
  siliconModelsTouched.value = false
  customModels.value = Array.isArray(payload.custom_models) ? [...payload.custom_models] : []
  if (!siliconKeyDirty.value) siliconKey.value = ''
  if (!customKeyDirty.value) customKey.value = ''
  if (!siliconKeyDirty.value) siliconVisible.value = false
  if (!customKeyDirty.value) customVisible.value = false
  accountN.value = Number(payload.account_parallel || accountN.value)
  courseN.value = Number(payload.course_parallel || courseN.value)
  browserOn.value = Boolean(payload.browser_visible_default)
  logOn.value = payload.log_enabled !== false
}

async function loadSettings() {
  const settings = await window.kaida?.getSettings() as SettingsPayload | undefined
  if (!settings) return
  applySettings(settings)
  statusText.value = '已加载本机配置'
}

function formPayload() {
  return {
    provider: aiProvider.value,
    baseUrl: aiProvider.value === 'custom' ? customBaseUrl.value : '',
    apiKey: aiProvider.value === 'custom'
      ? (customKeyDirty.value ? customKey.value : '')
      : (siliconKeyDirty.value ? siliconKey.value : ''),
    models: [...activeModels.value],
  }
}

async function save() {
  if (accountN.value < 1 || courseN.value < 1) {
    saved.value = false
    validateFail.value = '并行至少为 1'
    notify({ kind: 'error', message: validateFail.value })
    return
  }
  validateFail.value = ''
  if (aiProvider.value === 'custom') {
    if (!customBaseUrl.value.trim()) {
      validateFail.value = '请填写自定义 API 地址'
      notify({ kind: 'error', message: validateFail.value })
      return
    }
    if (!customModels.value.length) {
      validateFail.value = '请先获取并选择至少一个模型'
      notify({ kind: 'error', message: validateFail.value })
      return
    }
    if (!customKeySaved.value && !customKey.value.trim()) {
      validateFail.value = '请填写自定义 API Key'
      notify({ kind: 'error', message: validateFail.value })
      return
    }
  }
  statusText.value = '正在保存'
  const result = await window.kaida?.saveSettings({
    ai_provider: aiProvider.value,
    siliconflow_key: siliconKeyDirty.value ? siliconKey.value : '',
    custom_base_url: customBaseUrl.value,
    custom_api_key: customKeyDirty.value ? customKey.value : '',
    siliconflow_models: siliconUsesDefault.value && !siliconModelsTouched.value ? [] : [...siliconModels.value],
    custom_models: [...customModels.value],
    account_parallel: accountN.value,
    course_parallel: courseN.value,
    browser_visible_default: browserOn.value,
    log_enabled: logOn.value,
  })
  if (result && !result.ok) {
    saved.value = false
    encryptFail.value = result.error || '保存失败'
    statusText.value = '保存失败'
    notify({ kind: 'error', message: encryptFail.value })
    return
  }
  encryptFail.value = ''
  saved.value = true
  siliconKeyDirty.value = false
  customKeyDirty.value = false
  await loadSettings()
  statusText.value = '已保存最新配置'
  notify({ kind: 'success', message: 'AI 配置已保存' })
}

function restore() {
  aiProvider.value = 'siliconflow'
  accountN.value = 2
  courseN.value = 2
  browserOn.value = false
  logOn.value = true
  siliconKey.value = ''
  customKey.value = ''
  customBaseUrl.value = ''
  siliconKeyDirty.value = false
  customKeyDirty.value = false
  siliconUsesDefault.value = true
  siliconModelsTouched.value = false
  siliconModels.value = [...defaultModels.value]
  customModels.value = []
  saved.value = true
  statusText.value = '已恢复默认值，等待保存'
  notify({ kind: 'info', message: '已恢复默认值，点击保存后生效' })
}

async function revealKey(provider: AiProvider) {
  const result = await window.kaida?.revealSecret(provider)
  if (!result?.ok) {
    notify({ kind: 'error', message: '无法读取已保存的 Key' })
    return
  }
  if (provider === 'siliconflow') {
    siliconKey.value = result.key
    siliconVisible.value = true
    siliconKeyDirty.value = false
  } else {
    customKey.value = result.key
    customVisible.value = true
    customKeyDirty.value = false
  }
}

async function toggleKeyVisibility(provider: AiProvider) {
  if (provider === 'siliconflow') {
    if (!siliconKey.value && siliconKeySaved.value) {
      await revealKey('siliconflow')
      return
    }
    siliconVisible.value = !siliconVisible.value
  } else {
    if (!customKey.value && customKeySaved.value) {
      await revealKey('custom')
      return
    }
    customVisible.value = !customVisible.value
  }
}

async function copyKey(provider: AiProvider) {
  const value = provider === 'siliconflow' ? siliconKey.value : customKey.value
  if (value && value !== '********') {
    await navigator.clipboard?.writeText(value)
    notify({ kind: 'success', message: 'API Key 已复制' })
    return
  }
  const result = await window.kaida?.revealSecret(provider)
  if (result?.ok && result.key) {
    await navigator.clipboard?.writeText(result.key)
    notify({ kind: 'success', message: 'API Key 已复制' })
  }
}

async function openModels() {
  modelsOpen.value = true
  modelsLoading.value = true
  modelsError.value = ''
  modelSearch.value = ''
  modelSelection.value = [...activeModels.value]
  modelCatalog.value = [...activeModels.value]
  const result = await window.kaida?.fetchModels(formPayload())
  modelsLoading.value = false
  if (!result?.ok) {
    modelsError.value = result?.error || '获取模型失败'
    notify({ kind: 'error', message: modelsError.value })
    return
  }
  const fetched = Array.isArray(result.models) ? result.models : []
  modelCatalog.value = [...new Set([...fetched, ...modelSelection.value])]
  notify({ kind: 'success', message: `获取到 ${fetched.length} 个模型` })
}

function toggleModel(model: string) {
  const index = modelSelection.value.indexOf(model)
  if (index >= 0) modelSelection.value = modelSelection.value.filter((item) => item !== model)
  else modelSelection.value = [...modelSelection.value, model]
}

function selectAllModels() {
  const next = [...modelSelection.value]
  for (const model of filteredCatalog.value) if (!next.includes(model)) next.push(model)
  modelSelection.value = next
}

function clearModelSelection() {
  modelSelection.value = []
}

function moveModel(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= modelSelection.value.length) return
  const next = [...modelSelection.value]
  const [model] = next.splice(index, 1)
  next.splice(target, 0, model)
  modelSelection.value = next
}

function removeSelectedModel(model: string) {
  modelSelection.value = modelSelection.value.filter((item) => item !== model)
}

function reorderSelection(source: string, target: string) {
  const from = modelSelection.value.indexOf(source)
  const to = modelSelection.value.indexOf(target)
  if (from < 0 || to < 0 || from === to) return
  const next = [...modelSelection.value]
  const [model] = next.splice(from, 1)
  next.splice(to, 0, model)
  modelSelection.value = next
}

function startDrag(model: string, event: DragEvent) {
  draggedModel.value = model
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', model)
  }
}

function overDrag(model: string, event: DragEvent) {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  if (draggedModel.value && draggedModel.value !== model) dragOverModel.value = model
}

function takeDragged(event: DragEvent): string {
  return draggedModel.value || event.dataTransfer?.getData('text/plain') || ''
}

function dropSelection(target: string, event: DragEvent) {
  event.preventDefault()
  const from = takeDragged(event)
  if (from) reorderSelection(from, target)
  draggedModel.value = ''
  dragOverModel.value = ''
}

function dropActive(target: string, event: DragEvent) {
  event.preventDefault()
  const from = takeDragged(event)
  if (from) reorderActiveModels(from, target)
  draggedModel.value = ''
  dragOverModel.value = ''
}

function endDrag() {
  draggedModel.value = ''
  dragOverModel.value = ''
}

function confirmModels() {
  if (!modelSelection.value.length) {
    modelsError.value = '至少选择一个模型'
    return
  }
  if (aiProvider.value === 'siliconflow') {
    siliconModels.value = [...modelSelection.value]
    siliconUsesDefault.value = false
    siliconModelsTouched.value = true
  } else {
    customModels.value = [...modelSelection.value]
  }
  modelsOpen.value = false
  notify({ kind: 'success', message: `已选择 ${modelSelection.value.length} 个模型` })
}

function applyActiveModels(list: string[]) {
  if (aiProvider.value === 'siliconflow') {
    siliconModels.value = list
    siliconUsesDefault.value = false
    siliconModelsTouched.value = true
  } else {
    customModels.value = list
  }
}

function moveActiveModel(index: number, delta: number) {
  const list = [...activeModels.value]
  const target = index + delta
  if (target < 0 || target >= list.length) return
  const [model] = list.splice(index, 1)
  list.splice(target, 0, model)
  applyActiveModels(list)
}

function removeActiveModel(model: string) {
  if (aiProvider.value === 'siliconflow') {
    siliconModels.value = siliconModels.value.filter((item) => item !== model)
    siliconUsesDefault.value = false
    siliconModelsTouched.value = true
  } else {
    customModels.value = customModels.value.filter((item) => item !== model)
  }
}

function reorderActiveModels(source: string, target: string) {
  const list = [...activeModels.value]
  const from = list.indexOf(source)
  const to = list.indexOf(target)
  if (from < 0 || to < 0 || from === to) return
  const [model] = list.splice(from, 1)
  list.splice(to, 0, model)
  applyActiveModels(list)
}

async function testConn() {
  if (!activeModels.value.length) {
    validateFail.value = '请先获取并选择模型'
    notify({ kind: 'error', message: validateFail.value })
    return
  }
  testing.value = true
  connectivityOpen.value = true
  statusText.value = '正在逐个检测 AI 模型'
  const result = await window.kaida?.testConnectivity(formPayload())
  testing.value = false
  connectivityResults.value = result?.results || []
  connectivitySummary.value = result?.summary || '检测失败'
  connectivityTestedAt.value = result?.testedAt || ''
  validateFail.value = result?.results?.length ? '' : (result?.summary || '未取得模型检测结果')
  statusText.value = connectivitySummary.value
  notify({ kind: result?.results?.some((item) => item.ok) ? 'info' : 'error', message: connectivitySummary.value })
}

async function retestModel(model: string) {
  if (retestingModel.value) return
  retestingModel.value = model
  const result = await window.kaida?.testConnectivityModel({ ...formPayload(), model })
  const next = result?.results?.[0]
  if (next) {
    connectivityResults.value = connectivityResults.value.map((item) => item.model === model ? next : item)
    connectivitySummary.value = summarizeConnectivity(connectivityResults.value)
    connectivityTestedAt.value = result?.testedAt || connectivityTestedAt.value
  }
  retestingModel.value = ''
}

function applyConnectivityProgress(payload: unknown) {
  const data = payload as { results?: ConnectivityRow[]; targetModel?: string }
  if (!Array.isArray(data.results)) return
  if (!data.targetModel) {
    connectivityResults.value = data.results
    return
  }
  const next = data.results[0]
  if (next) connectivityResults.value = connectivityResults.value.map((item) => item.model === data.targetModel ? next : item)
}

let offConnectivity: (() => void) | undefined
let offSettings: (() => void) | undefined
onMounted(async () => {
  offConnectivity = window.kaida?.onConnectivityProgress(applyConnectivityProgress)
  offSettings = window.kaida?.onSettingsChanged(() => { void loadSettings() })
  await loadSettings()
})
onUnmounted(() => {
  offConnectivity?.()
  offSettings?.()
})
</script>

<template>
  <div class="min-h-[calc(100vh-64px)] bg-[#F7F8FB] font-sans text-slate-800 antialiased selection:bg-[#4F46E5] selection:text-white">
    <main class="relative z-10 w-full pt-16">
      <div class="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-8 pb-28 pt-6">
        <div class="flex flex-col justify-between gap-4 rounded-2xl border-[0.5px] border-slate-200 bg-white px-7 py-5 shadow-sm transition-all duration-300 anim-fade-up hover:shadow-md md:flex-row md:items-center">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl border-[0.5px] border-indigo-100 bg-indigo-50 text-[#4F46E5]"><span class="material-symbols-outlined text-[22px]">tune</span></div>
            <div>
              <div class="flex items-center gap-2">
                <h1 class="text-[22px] font-semibold leading-none tracking-tight text-slate-900">系统偏好设置</h1>
                <span data-settings-version class="rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-[#4F46E5]" :aria-label="`当前版本 ${appVersion}`">v{{ appVersion }}</span>
              </div>
              <p class="mt-1 text-[13px] text-slate-500">管理 AI 接口、模型顺序与运行方式</p>
            </div>
          </div>
          <div class="flex items-center gap-4">
            <span class="inline-flex items-center gap-2 text-xs text-slate-500" role="status">
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              <span class="max-w-[280px] truncate">{{ statusText }}</span>
            </span>
            <button class="inline-flex items-center gap-1.5 rounded-lg border-[0.5px] border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 transition-colors duration-200 hover:bg-slate-50 disabled:opacity-50" type="button" :disabled="testing" @click="testConn">
              <span class="material-symbols-outlined text-[16px] text-slate-400">electrical_services</span><span>{{ testing ? '检测中' : '连通性测试' }}</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div class="flex flex-col gap-5 lg:contents">
            <section class="flex flex-col overflow-hidden rounded-2xl border-[0.5px] border-slate-200 bg-white shadow-sm transition-all duration-300 anim-fade-up-delay-1 hover:shadow-md lg:col-span-12">
              <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 px-6 py-4">
                <div class="flex items-center gap-2.5">
                  <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#4F46E5]"><span class="material-symbols-outlined text-[18px]">hub</span></div>
                  <div><span class="block text-base font-semibold text-slate-900">云端与接口连接</span><span class="mt-0.5 block text-xs text-slate-500">选择服务商，保存密钥并设置模型顺序</span></div>
                </div>
                <span class="text-xs text-slate-400">默认硅基流动</span>
              </div>

              <div class="flex flex-col gap-5 p-6 lg:grid lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:items-start lg:gap-6">
                <div class="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:row-span-3">
                <div class="inline-flex w-fit rounded-lg border-[0.5px] border-slate-200 bg-slate-50 p-0.5" role="group" aria-label="AI 服务商">
                  <button id="provider-siliconflow" type="button" :aria-pressed="aiProvider === 'siliconflow'" :disabled="running" :class="aiProvider === 'siliconflow' ? 'bg-white text-[#4F46E5] shadow-sm' : 'text-slate-500 hover:text-slate-700'" class="rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 disabled:opacity-50" @click="aiProvider = 'siliconflow'">硅基流动</button>
                  <button id="provider-custom" type="button" :aria-pressed="aiProvider === 'custom'" :disabled="running" :class="aiProvider === 'custom' ? 'bg-white text-[#4F46E5] shadow-sm' : 'text-slate-500 hover:text-slate-700'" class="rounded-[7px] px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 disabled:opacity-50" @click="aiProvider = 'custom'">自定义</button>
                </div>

                <div v-if="aiProvider === 'siliconflow'" class="flex flex-col gap-1.5">
                  <div class="flex items-center justify-between gap-3">
                    <label class="flex items-center gap-1.5 text-xs font-medium text-slate-600" for="siliconflow-key"><span class="material-symbols-outlined text-[16px] text-slate-400">key</span><span>硅基流动 API Key</span></label>
                    <span v-if="siliconKeySaved" class="inline-flex items-center gap-1.5 font-mono text-xs text-emerald-600"><span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>已保存 {{ siliconKeyHint }}</span>
                  </div>
                  <div class="relative flex items-center rounded-lg transition-all duration-200 focus-within:ring-2 focus-within:ring-indigo-100">
                    <input id="siliconflow-key" v-model="siliconKey" :type="siliconVisible ? 'text' : 'password'" :disabled="running" :placeholder="siliconKeySaved ? '已保存，留空继续使用' : '请输入 API Key'" class="h-10 w-full rounded-lg border-[0.5px] border-slate-200 bg-white pl-3.5 pr-20 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none disabled:opacity-60" autocomplete="off" @input="siliconKeyDirty = true">
                    <div class="absolute right-1.5 flex items-center gap-0.5">
                      <button class="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300" title="复制" type="button" @click="copyKey('siliconflow')"><span class="material-symbols-outlined text-[16px]">content_copy</span></button>
                      <button class="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300" title="显隐" type="button" @click="toggleKeyVisibility('siliconflow')"><span class="material-symbols-outlined text-[17px]">{{ siliconVisible ? 'visibility_off' : 'visibility' }}</span></button>
                    </div>
                  </div>
                </div>

                <div v-else class="flex flex-col gap-4">
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center justify-between gap-3">
                      <label class="flex items-center gap-1.5 text-xs font-medium text-slate-600" for="custom-base-url"><span class="material-symbols-outlined text-[16px] text-slate-400">link</span><span>API 地址</span></label>
                      <span class="text-xs text-slate-400">填到 /v1 即可</span>
                    </div>
                    <input id="custom-base-url" v-model="customBaseUrl" :disabled="running" placeholder="https://api.example.com/v1" class="h-10 w-full rounded-lg border-[0.5px] border-slate-200 bg-white px-3.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60" autocomplete="off">
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <div class="flex items-center justify-between gap-3">
                      <label class="flex items-center gap-1.5 text-xs font-medium text-slate-600" for="custom-api-key"><span class="material-symbols-outlined text-[16px] text-slate-400">key</span><span>API Key</span></label>
                      <span v-if="customKeySaved" class="inline-flex items-center gap-1.5 font-mono text-xs text-emerald-600"><span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>已保存 {{ customKeyHint }}</span>
                    </div>
                    <div class="relative flex items-center rounded-lg transition-all duration-200 focus-within:ring-2 focus-within:ring-indigo-100">
                      <input id="custom-api-key" v-model="customKey" :type="customVisible ? 'text' : 'password'" :disabled="running" :placeholder="customKeySaved ? '已保存，留空继续使用' : '请输入 API Key'" class="h-10 w-full rounded-lg border-[0.5px] border-slate-200 bg-white pl-3.5 pr-20 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none disabled:opacity-60" autocomplete="off" @input="customKeyDirty = true">
                      <div class="absolute right-1.5 flex items-center gap-0.5">
                        <button class="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300" title="复制" type="button" @click="copyKey('custom')"><span class="material-symbols-outlined text-[16px]">content_copy</span></button>
                        <button class="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300" title="显隐" type="button" @click="toggleKeyVisibility('custom')"><span class="material-symbols-outlined text-[17px]">{{ customVisible ? 'visibility_off' : 'visibility' }}</span></button>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="rounded-lg bg-slate-50 p-4">
                  <div class="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                    <span>{{ activeKeySaved ? '已保存，下次打开自动沿用' : '填写并保存后，下次打开自动沿用' }}</span>
                  </div>
                  <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span class="font-medium text-slate-700">{{ activeProviderLabel }}</span>
                    <span>{{ activeModelSummary }}</span>
                  </div>
                </div>
                </div>

                <div class="rounded-xl border-[0.5px] border-slate-200 bg-white p-4 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:self-stretch">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div class="text-[13px] font-semibold text-slate-800">已选模型</div>
                      <div class="mt-0.5 text-xs text-slate-500">{{ activeProviderLabel }}，{{ activeModelSummary }}。按从上到下依次尝试，拖动可调整顺序</div>
                    </div>
                    <button id="fetch-models-btn" type="button" :disabled="running" class="inline-flex items-center gap-1.5 rounded-lg border-[0.5px] border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-[#4F46E5] transition-colors hover:bg-indigo-50 disabled:opacity-50" @click="openModels">
                      <span class="material-symbols-outlined text-[16px]">refresh</span><span>获取模型</span>
                    </button>
                  </div>
                  <div v-if="activeModels.length" class="mt-3 flex flex-col gap-1.5">
                    <div
                      v-for="(model, index) in visibleSelectedModels"
                      :key="model"
                      :data-model-row="model"
                      draggable="true"
                      class="flex cursor-grab items-center gap-2 rounded-lg border-[0.5px] border-slate-200 bg-white px-2.5 py-1.5 transition-colors hover:bg-slate-50/80 active:cursor-grabbing"
                      :class="dragOverModel === model ? 'border-indigo-300 bg-indigo-50/50' : ''"
                      @dragstart="startDrag(model, $event)"
                      @dragover="overDrag(model, $event)"
                      @drop="dropActive(model, $event)"
                      @dragend="endDrag"
                    >
                      <span class="material-symbols-outlined text-[15px] text-slate-300" aria-hidden="true">drag_indicator</span>
                      <span class="w-5 shrink-0 text-right font-mono text-xs text-slate-400">{{ String(index + 1).padStart(2, '0') }}</span>
                      <span class="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500 md:inline">{{ modelFamily(model) }}</span>
                      <span class="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{{ model }}</span>
                      <button type="button" class="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-30" title="上移" :aria-label="`上移 ${model}`" :disabled="running || index === 0" @click="moveActiveModel(index, -1)"><span class="material-symbols-outlined text-[15px]">arrow_upward</span></button>
                      <button type="button" class="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-30" title="下移" :aria-label="`下移 ${model}`" :disabled="running || index === activeModels.length - 1" @click="moveActiveModel(index, 1)"><span class="material-symbols-outlined text-[15px]">arrow_downward</span></button>
                      <button type="button" class="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-30" title="移除" :aria-label="`移除 ${model}`" :disabled="running" @click="removeActiveModel(model)"><span class="material-symbols-outlined text-[15px]">close</span></button>
                    </div>
                    <button v-if="activeModels.length > 6" type="button" class="mt-1 w-fit text-xs font-semibold text-[#4F46E5] hover:underline" @click="modelsExpanded = !modelsExpanded">{{ modelsExpanded ? '收起' : `展开全部 ${activeModels.length} 个` }}</button>
                  </div>
                  <p v-else class="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3 py-3 text-xs text-slate-500">还没有选择模型，请先获取模型。</p>
                </div>
              </div>
              <div class="flex items-center gap-2 border-t-[0.5px] border-slate-100 px-6 py-3 text-xs text-slate-500">
                <span class="material-symbols-outlined text-[16px] text-slate-400">lock</span><span>Key 只保存在本机，保存后无需重复填写</span>
              </div>
            </section>

            <section class="flex flex-col overflow-hidden rounded-2xl border-[0.5px] border-slate-200 bg-white shadow-sm transition-all duration-300 anim-fade-up-delay-3 hover:shadow-md lg:order-3 lg:col-span-5">
              <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 px-6 py-4">
                <div class="flex items-center gap-2.5">
                  <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#4F46E5]"><span class="material-symbols-outlined text-[18px]">terminal</span></div>
                  <div><span class="block text-base font-semibold text-slate-900">运行环境</span><span class="mt-0.5 block text-xs text-slate-500">控制浏览器窗口与运行日志</span></div>
                </div>
              </div>
              <div class="flex flex-col gap-3 p-5">
                <div class="flex items-center justify-between rounded-lg border-[0.5px] border-slate-200 bg-white p-3">
                  <div class="flex items-center gap-3"><div class="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500"><span class="material-symbols-outlined text-[18px]">visibility</span></div><div class="flex flex-col"><span class="text-[13px] font-medium text-slate-800">显示浏览器窗口</span><span class="mt-0.5 text-xs text-slate-500">关闭后静默运行</span></div></div>
                  <label class="group relative inline-flex cursor-pointer select-none items-center"><input id="browser-toggle" v-model="browserOn" class="peer sr-only" type="checkbox"><div class="h-6 w-11 rounded-full bg-slate-200 transition-colors duration-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-all after:duration-300 after:content-[''] peer-checked:bg-[#4F46E5] peer-checked:after:translate-x-5"></div></label>
                </div>
                <div class="flex items-center justify-between rounded-lg border-[0.5px] border-slate-200 bg-white p-3">
                  <div class="flex items-center gap-3"><div class="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500"><span class="material-symbols-outlined text-[18px]">assignment</span></div><div class="flex flex-col"><span class="text-[13px] font-medium text-slate-800">详细运行日志</span><span class="mt-0.5 text-xs text-slate-500">记录模型研判与答题过程</span></div></div>
                  <label class="group relative inline-flex cursor-pointer select-none items-center"><input id="log-toggle" v-model="logOn" class="peer sr-only" type="checkbox"><div class="h-6 w-11 rounded-full bg-slate-200 transition-colors duration-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-all after:duration-300 after:content-[''] peer-checked:bg-[#4F46E5] peer-checked:after:translate-x-5"></div></label>
                </div>
              </div>
            </section>
          </div>

          <div class="flex flex-col gap-5 lg:contents">
            <section class="flex flex-col overflow-hidden rounded-2xl border-[0.5px] border-slate-200 bg-white shadow-sm transition-all duration-300 anim-fade-up-delay-2 hover:shadow-md lg:order-2 lg:col-span-7">
              <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 px-6 py-4">
                <div class="flex items-center gap-2.5">
                  <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#4F46E5]"><span class="material-symbols-outlined text-[18px]">speed</span></div>
                  <div><span class="block text-base font-semibold text-slate-900">执行与并发</span><span class="mt-0.5 block text-xs text-slate-500">同时运行的账号与课程数量</span></div>
                </div>
              </div>
              <div class="flex flex-col gap-4 p-6">
                <p v-if="running" class="rounded-lg border-[0.5px] border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">任务运行中，AI 与并发配置已锁定</p>
                <div class="grid grid-cols-2 gap-3.5">
                  <div class="flex flex-col justify-between gap-3 rounded-lg border-[0.5px] border-slate-200 bg-white p-3.5">
                    <div class="flex items-center justify-between"><span class="text-[13px] font-medium text-slate-700">账号并发</span><span class="font-mono text-xs text-slate-400">最多 8</span></div>
                    <div class="flex items-center justify-between rounded-lg border-[0.5px] border-slate-200 bg-slate-50/60 p-1">
                      <button class="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-40" type="button" :disabled="running" @click="decAccount()">-</button>
                      <div class="flex flex-col items-center leading-none"><input id="account-concurrency" class="pointer-events-none w-10 bg-transparent text-center font-mono text-base font-semibold text-[#4F46E5] focus:outline-none" :value="accountN" readonly type="number"><span class="mt-1 text-xs text-slate-400">线程</span></div>
                      <button class="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-40" type="button" :disabled="running" @click="incAccount()">+</button>
                    </div>
                  </div>
                  <div class="flex flex-col justify-between gap-3 rounded-lg border-[0.5px] border-slate-200 bg-white p-3.5">
                    <div class="flex items-center justify-between"><span class="text-[13px] font-medium text-slate-700">课程并发</span><span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-500" data-course-cap="8">Max 8</span></div>
                    <div class="flex items-center justify-between rounded-lg border-[0.5px] border-slate-200 bg-slate-50/60 p-1">
                      <button class="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-40" type="button" :disabled="running" @click="decCourse()">-</button>
                      <div class="flex flex-col items-center leading-none"><input id="course-concurrency" class="pointer-events-none w-10 bg-transparent text-center font-mono text-base font-semibold text-[#4F46E5] focus:outline-none" :value="courseN" readonly type="number"><span class="mt-1 text-xs text-slate-400">任务</span></div>
                      <button class="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-40" type="button" :disabled="running" @click="incCourse()">+</button>
                    </div>
                  </div>
                </div>
                <div class="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5">
                  <span class="text-xs text-slate-500">推荐账号 {{ machine.recommendedAccount }}，课程 {{ machine.recommendedCourse }}</span>
                  <span class="text-xs font-medium" :class="aboveRecommendation ? 'text-amber-600' : 'text-emerald-600'">{{ aboveRecommendation ? '高于建议' : '合适' }}</span>
                </div>
              </div>
            </section>
          </div>
        </div>

        <div class="pointer-events-none fixed inset-x-0 bottom-0 z-[70] px-8 pb-4" role="region" aria-label="保存配置">
          <div class="pointer-events-auto mx-auto flex w-full max-w-[calc(1320px-4rem)] flex-col justify-between gap-3 rounded-xl border-[0.5px] border-slate-200 bg-white/95 px-5 py-3 shadow-[0_12px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur-md sm:flex-row sm:items-center">
            <div class="flex items-center gap-2 text-xs text-slate-500"><span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span><span>保存后立即生效，无需重启</span></div>
            <div class="flex flex-wrap items-center gap-3">
              <button class="h-9 rounded-lg border-[0.5px] border-slate-200 bg-white px-4 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40" type="button" :disabled="running" @click="restore">恢复默认</button>
              <div id="save-hint" class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600"><span class="material-symbols-outlined text-[15px]">check_circle</span><span>{{ saved ? '已保存' : (encryptFail || validateFail || '等待保存') }}</span></div>
              <button id="save-btn" class="flex h-9 items-center gap-2 rounded-lg bg-[var(--indigo-9)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:opacity-40" type="button" :disabled="running" @click="save"><span class="material-symbols-outlined text-[16px]">save</span><span>保存并应用</span></button>
            </div>
          </div>
        </div>
      </div>
    </main>

    <div v-if="connectivityOpen" class="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/25 p-6 backdrop-blur-sm" @click.self="connectivityOpen = false">
      <section role="dialog" aria-modal="true" aria-labelledby="connectivity-title" class="max-h-[82vh] w-full max-w-3xl overflow-hidden rounded-2xl border-[0.5px] border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 px-6 py-4">
          <div><h2 id="connectivity-title" class="text-base font-semibold text-slate-900">AI 模型连通性测试</h2><p class="mt-1 text-xs text-slate-500">测试当前已选模型，不改变降级顺序</p></div>
          <button type="button" class="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-slate-400 hover:bg-slate-100" aria-label="关闭连通性测试" @click="connectivityOpen = false">×</button>
        </div>
        <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 bg-slate-50/70 px-6 py-3">
          <span class="text-[13px] font-medium text-slate-700">{{ connectivitySummary }}</span>
          <span class="text-xs text-slate-500">{{ connectivityTestedAt ? new Date(connectivityTestedAt).toLocaleString() : '检测中…' }}</span>
        </div>
        <div class="grid max-h-[60vh] grid-cols-1 gap-2 overflow-auto p-6 md:grid-cols-2">
          <div v-for="item in connectivityResults" :key="item.model" class="flex items-center justify-between gap-3 rounded-lg border-[0.5px] border-slate-200 bg-white px-3 py-2.5">
            <div class="min-w-0"><div class="truncate font-mono text-xs text-slate-800">{{ item.model }}</div><div class="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-500"><span>{{ item.reason || (item.status === 'queued' ? '排队' : item.status === 'running' ? '检测中' : item.ok ? '可用' : '失败') }}</span><span v-if="item.elapsedMs">{{ item.elapsedMs }}ms</span><span v-if="item.httpStatus">HTTP {{ item.httpStatus }}</span></div></div>
            <div class="flex shrink-0 items-center gap-2">
              <button v-if="item.status === 'failed'" type="button" class="rounded-md border-[0.5px] border-slate-200 px-2 py-1 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50" :disabled="Boolean(retestingModel)" @click="retestModel(item.model)">{{ retestingModel === item.model ? '重测中' : '重新检测' }}</button>
              <span class="text-lg" :class="item.status === 'success' ? 'text-emerald-600' : item.status === 'failed' ? 'text-red-500' : 'text-indigo-500'">{{ item.status === 'success' ? '✓' : item.status === 'failed' ? '✕' : item.status === 'running' ? '…' : '○' }}</span>
            </div>
          </div>
          <div v-if="testing" class="col-span-full py-8 text-center text-sm text-slate-500">正在按受控并发检测模型…</div>
        </div>
      </section>
    </div>

    <div v-if="modelsOpen" class="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/25 p-6 backdrop-blur-sm" @click.self="modelsOpen = false">
      <section role="dialog" aria-modal="true" aria-labelledby="models-title" class="flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border-[0.5px] border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b-[0.5px] border-slate-100 px-6 py-4">
          <div><h2 id="models-title" class="text-base font-semibold text-slate-900">获取模型</h2><p class="mt-1 text-xs text-slate-500">{{ activeProviderLabel }}，已选 {{ modelSelection.length }} 个</p></div>
          <button type="button" class="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-slate-400 hover:bg-slate-100" aria-label="关闭模型选择" @click="modelsOpen = false">×</button>
        </div>
        <div class="flex flex-col gap-4 overflow-hidden p-6">
          <div v-if="modelsError" class="rounded-lg border-[0.5px] border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{{ modelsError }}</div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="model-search" v-model="modelSearch" placeholder="搜索模型" class="h-9 min-w-[220px] flex-1 rounded-lg border-[0.5px] border-slate-200 bg-white px-3 font-mono text-xs text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100">
            <button type="button" class="rounded-lg border-[0.5px] border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50" @click="selectAllModels">全选</button>
            <button type="button" class="rounded-lg border-[0.5px] border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50" @click="clearModelSelection">清空</button>
          </div>
          <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2">
            <div class="flex min-h-0 flex-col rounded-xl border-[0.5px] border-slate-200">
              <div class="border-b-[0.5px] border-slate-100 px-3 py-2 text-xs font-medium text-slate-700">候选模型</div>
              <div class="max-h-[48vh] overflow-auto p-2">
                <div v-if="modelsLoading" class="py-8 text-center text-sm text-slate-500">正在获取模型…</div>
                <template v-else>
                  <section v-for="group in groupedCatalog" :key="group.family" class="mb-1">
                    <div class="sticky top-0 z-10 flex items-center justify-between bg-white/95 px-2 py-1.5 text-xs font-medium text-slate-500 backdrop-blur-sm">
                      <span>{{ group.family }}</span>
                      <span>{{ group.models.length }}</span>
                    </div>
                    <label v-for="model in group.models" :key="model" class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 hover:bg-slate-50">
                      <input type="checkbox" :checked="modelSelection.includes(model)" class="h-4 w-4 rounded border-slate-300 text-[#4F46E5] focus:ring-indigo-500" @change="toggleModel(model)">
                      <span class="min-w-0 flex-1 truncate font-mono text-xs text-slate-700" :title="model">{{ model }}</span>
                    </label>
                  </section>
                  <div v-if="!groupedCatalog.length" class="py-8 text-center text-sm text-slate-500">没有可显示的模型</div>
                </template>
              </div>
            </div>
            <div class="flex min-h-0 flex-col rounded-xl border-[0.5px] border-slate-200">
              <div class="border-b-[0.5px] border-slate-100 px-3 py-2 text-xs font-medium text-slate-700">已选顺序，从上到下，可拖动</div>
              <div class="max-h-[48vh] overflow-auto p-2">
                <div v-if="!modelSelection.length" class="flex min-h-[180px] items-center justify-center px-6 text-center text-xs leading-5 text-slate-400">从左侧勾选模型，按从上到下设置降级顺序</div>
                <div
                  v-for="(model, index) in modelSelection"
                  v-else
                  :key="model"
                  :data-model-row="model"
                  draggable="true"
                  class="flex cursor-grab items-center gap-1.5 rounded-md border-[0.5px] border-slate-200 bg-white px-2 py-1.5 transition-colors hover:bg-slate-50 active:cursor-grabbing"
                  :class="dragOverModel === model ? 'border-indigo-300 bg-indigo-50/60' : ''"
                  @dragstart="startDrag(model, $event)"
                  @dragover="overDrag(model, $event)"
                  @drop="dropSelection(model, $event)"
                  @dragend="endDrag"
                >
                  <span class="material-symbols-outlined text-[14px] text-slate-300" aria-hidden="true">drag_indicator</span>
                  <span class="w-5 shrink-0 text-right font-mono text-xs text-slate-400">{{ String(index + 1).padStart(2, '0') }}</span>
                  <span class="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500 sm:inline">{{ modelFamily(model) }}</span>
                  <span class="min-w-0 flex-1 truncate font-mono text-xs text-slate-700" :title="model">{{ model }}</span>
                  <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" :aria-label="`上移 ${model}`" :disabled="index === 0" @click="moveModel(index, -1)"><span class="material-symbols-outlined text-[14px]">arrow_upward</span></button>
                  <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" :aria-label="`下移 ${model}`" :disabled="index === modelSelection.length - 1" @click="moveModel(index, 1)"><span class="material-symbols-outlined text-[14px]">arrow_downward</span></button>
                  <button type="button" class="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" :aria-label="`移除 ${model}`" @click="removeSelectedModel(model)"><span class="material-symbols-outlined text-[14px]">close</span></button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 border-t-[0.5px] border-slate-100 px-6 py-4">
          <button type="button" class="rounded-lg border-[0.5px] border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50" @click="modelsOpen = false">取消</button>
          <button id="confirm-models-btn" type="button" class="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]" @click="confirmModels">确认选择</button>
        </div>
      </section>
    </div>
  </div>
</template>
