<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PageId } from '../types/shell'

const emit = defineEmits<{ go: [PageId] }>()
function go(id: PageId) {
  emit('go', id)
}

const fileName = ref('尚未选择题库文件')
const fileSize = ref(0)
const durationMs = ref(0)
const importing = ref(false)
const imported = ref(false)
const error = ref('')
const result = ref({ added: 0, merged: 0, conflict: 0, duplicate: 0, skipped: 0, failed: 0 })
const total = computed(() => Object.values(result.value).reduce((sum, value) => sum + value, 0))
const hasFailures = computed(() => result.value.failed > 0)
const fileType = computed(() => {
  if (fileName.value.toLowerCase().endsWith('.xlsx')) return 'XLSX'
  if (fileName.value.toLowerCase().endsWith('.json')) return 'JSON'
  return '题库文件'
})
const importStatus = computed(() => {
  if (error.value) return error.value
  if (importing.value) return '正在导入题库…'
  if (!imported.value) return '等待选择题库文件'
  return hasFailures.value
    ? `导入结束：存在 ${result.value.failed} 题写入失败，耗时 ${durationMs.value}ms`
    : `导入完成：已同步到云端题库，耗时 ${durationMs.value}ms`
})
function percent(value: number) {
  return total.value ? ((value / total.value) * 100).toFixed(1) + '%' : '0%'
}
function pick() {
  void runImport()
}
async function runImport() {
  if (importing.value) return
  importing.value = true
  imported.value = false
  error.value = ''
  durationMs.value = 0
  result.value = { added: 0, merged: 0, conflict: 0, duplicate: 0, skipped: 0, failed: 0 }
  try {
    const r = await window.kaida?.importBankFile()
    if (!r || r.canceled) return
    if (!r.ok) {
      error.value = r.error || '题库导入失败'
      return
    }
    error.value = r.readbackConfirmed === false ? (r.error || '导入后回读未确认，请检查题库') : ''
    fileName.value = r.fileName || '已选择题库文件'
    fileSize.value = r.fileSize || 0
    durationMs.value = r.durationMs || 0
    result.value = {
      added: r.added || 0,
      merged: r.merged || 0,
      conflict: r.conflict || 0,
      duplicate: r.duplicate || 0,
      skipped: r.skipped || 0,
      failed: r.failed || 0,
    }
    imported.value = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '题库导入失败'
  } finally {
    importing.value = false
  }
}
function formatBytes(size: number) {
  return size > 1024 * 1024 ? (size / 1024 / 1024).toFixed(1) + ' MB' : size > 1024 ? (size / 1024).toFixed(1) + ' KB' : size + ' B'
}
</script>

<template>
  <div class="min-h-screen w-full bg-[#F8FAFC] pt-16 font-sans text-slate-900 antialiased selection:bg-[#4F46E5] selection:text-white">
    <main class="mx-auto flex w-full max-w-[760px] flex-col px-4 py-8 sm:px-6">
      <div class="mb-4 flex items-center justify-between gap-3">
        <button type="button" class="rounded-full border-[0.5px] border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2" @click="go('bank')">← 返回题库</button>
        <span class="rounded-full border-[0.5px] border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500">支持 JSON / XLSX</span>
      </div>
      <section class="w-full rounded-3xl border-[0.5px] border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div class="mb-5">
          <h1 class="text-2xl font-bold">导入题库</h1>
          <p class="mt-1 text-sm text-slate-500">文件内先去重并隔离冲突，再同步到云端。</p>
        </div>
        <div id="dropzone" role="button" tabindex="0" class="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border-[0.5px] border-dashed border-slate-200 bg-slate-50 p-4 text-left motion-safe:transition motion-safe:duration-200 motion-safe:ease-out hover:border-indigo-400 hover:bg-indigo-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" @click="pick" @keydown.enter.prevent="pick" @keydown.space.prevent="pick">
          <div class="flex min-w-0 flex-1 items-center gap-3">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-white text-indigo-600">
              <span class="material-symbols-outlined text-2xl" aria-hidden="true">description</span>
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-base font-semibold text-slate-900">{{ fileName }}</p>
              <p class="mt-0.5 truncate text-xs text-slate-500">{{ error || (importing ? '正在读取并校验文件…' : `${fileType}${fileSize ? `，${formatBytes(fileSize)}` : ''}`) }}</p>
            </div>
          </div>
          <button type="button" class="shrink-0 rounded-full border-[0.5px] border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50" id="reselect-btn" :disabled="importing" @click.stop="pick">重新选择</button>
        </div>
        <button type="button" class="btn-import mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#4F46E5] px-5 text-sm font-semibold text-white shadow-sm hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2" id="import-btn" :disabled="importing" @click="runImport">
          <span class="material-symbols-outlined text-2xl text-white import-icon motion-safe:transition-transform motion-reduce:transform-none" aria-hidden="true">file_download</span>
          <span id="btn-text">{{ importing ? '正在导入…' : '开始导入' }}</span>
        </button>
        <div id="status-banner" class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-full border-[0.5px] px-4 py-3" :class="hasFailures || error ? 'border-rose-200 bg-rose-50' : 'border-indigo-100 bg-indigo-50/70'" role="status" aria-live="polite">
          <div class="flex min-w-0 items-center gap-2">
            <span class="material-symbols-outlined text-base" :class="hasFailures || error ? 'text-rose-600' : 'text-indigo-600'" id="status-icon" aria-hidden="true">{{ hasFailures || error ? 'error' : 'check_circle' }}</span>
            <span class="min-w-0 break-words text-sm font-semibold text-slate-900" id="status-text">{{ importStatus }}</span>
          </div>
          <span class="shrink-0 rounded-full border-[0.5px] bg-white px-2.5 py-1 text-xs font-medium" :class="hasFailures || error ? 'border-rose-200 text-rose-600' : 'border-indigo-100 text-indigo-700'">{{ error ? '导入失败' : imported ? (hasFailures ? '存在写入失败' : '已同步到云端') : '等待导入' }}</span>
        </div>
        <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-slate-50 px-2 py-3">
            <span class="text-xs font-medium text-slate-600">新增</span>
            <span class="mt-1 font-mono text-2xl font-bold text-indigo-600" id="metric-added">{{ result.added }}</span>
          </div>
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-slate-50 px-2 py-3">
            <span class="text-xs font-medium text-slate-600">合并</span>
            <span class="mt-1 font-mono text-2xl font-bold text-indigo-700" id="metric-merged">{{ result.merged }}</span>
          </div>
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-slate-50 px-2 py-3">
            <span class="text-xs font-medium text-slate-600">冲突</span>
            <span class="mt-1 font-mono text-2xl font-bold text-amber-600" id="metric-conflict">{{ result.conflict }}</span>
          </div>
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-slate-50 px-2 py-3">
            <span class="text-xs font-medium text-slate-600">文件内重复</span>
            <span class="mt-1 font-mono text-2xl font-bold text-slate-700" id="metric-duplicate">{{ result.duplicate }}</span>
          </div>
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-slate-200 bg-slate-50 px-2 py-3">
            <span class="text-xs font-medium text-slate-600">跳过</span>
            <span class="mt-1 font-mono text-2xl font-bold text-slate-600" id="metric-skipped">{{ result.skipped }}</span>
          </div>
          <div class="flex flex-col items-center justify-center rounded-2xl border-[0.5px] border-rose-200 bg-rose-50 px-2 py-3">
            <span class="text-xs font-medium text-rose-700">写入失败</span>
            <span class="mt-1 font-mono text-2xl font-bold text-rose-600" id="metric-failed">{{ result.failed }}</span>
          </div>
        </div>
        <div class="mt-5 flex h-2 w-full gap-1 overflow-hidden rounded-full border-[0.5px] border-slate-200 bg-slate-100 p-0.5" id="progress-bar-container">
          <div class="h-full rounded-full bg-[#4F46E5] motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-added" :style="{ width: percent(result.added) }"></div>
          <div class="h-full rounded-full bg-indigo-500 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-merged" :style="{ width: percent(result.merged) }"></div>
          <div class="h-full rounded-full bg-amber-500 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-conflict" :style="{ width: percent(result.conflict) }"></div>
          <div class="h-full rounded-full bg-slate-500 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-duplicate" :style="{ width: percent(result.duplicate) }"></div>
          <div class="h-full rounded-full bg-slate-300 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-skipped" :style="{ width: percent(result.skipped) }"></div>
          <div class="h-full rounded-full bg-rose-500 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out" id="bar-failed" :style="{ width: percent(result.failed) }"></div>
        </div>
        <p class="mt-5 border-t-[0.5px] border-slate-100 pt-4 text-xs leading-5 text-slate-500">按题干和选项集合去重，选项顺序打乱仍视为同一题；同题不同答案不写入。</p>
      </section>
    </main>
  </div>
</template>
