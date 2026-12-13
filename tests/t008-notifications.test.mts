import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NotificationStore } from '../src/notifications.ts'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

test('T008 成功/信息/警告 3 秒自动消失，错误常驻', async () => {
  const store = new NotificationStore({ durationMs: 15, now: () => Date.now() })
  store.notify({ kind: 'success', message: '已保存' })
  store.notify({ kind: 'info', message: '正在获取' })
  store.notify({ kind: 'warning', message: '部分模型不可用' })
  store.notify({ kind: 'error', message: '获取模型失败' })
  assert.equal(store.snapshot().length, 4)
  await wait(40)
  const groups = store.snapshot()
  assert.deepEqual(groups.map((group) => group.kind), ['error'])
  assert.equal(groups[0].items.length, 1)
})

test('T008 同类型同文案合并计数，不重复堆叠', () => {
  const store = new NotificationStore({ durationMs: 1000, now: () => Date.now() })
  store.notify({ kind: 'success', message: '已保存' })
  store.notify({ kind: 'success', message: '已保存' })
  const group = store.snapshot()[0]
  assert.equal(group.items.length, 1)
  assert.equal(group.items[0].count, 2)
})

test('T008 通知按类型分组，错误组默认展开，普通组默认折叠', () => {
  const store = new NotificationStore({ durationMs: 1000, now: () => Date.now() })
  store.notify({ kind: 'success', message: '已保存' })
  store.notify({ kind: 'error', message: '保存失败' })
  const success = store.snapshot().find((group) => group.kind === 'success')
  const error = store.snapshot().find((group) => group.kind === 'error')
  assert.equal(success?.collapsed, true)
  assert.equal(error?.collapsed, false)
  assert.equal(error?.items[0].message, '保存失败')
})

test('T008 点击展开/收起，逐条关闭和清空错误', () => {
  const store = new NotificationStore({ durationMs: 1000, now: () => Date.now() })
  store.notify({ kind: 'success', message: 'a' })
  store.notify({ kind: 'success', message: 'b' })
  store.toggleGroup('success')
  assert.equal(store.snapshot()[0].collapsed, false)
  store.toggleGroup('success')
  assert.equal(store.snapshot()[0].collapsed, true)
  const error = store.notify({ kind: 'error', message: 'x' })
  store.dismiss(error.id)
  assert.equal(store.snapshot().some((group) => group.kind === 'error'), false)
  store.notify({ kind: 'error', message: 'y' })
  store.clear('error')
  assert.equal(store.snapshot().some((group) => group.kind === 'error'), false)
  store.clear()
  assert.equal(store.snapshot().length, 0)
})

test('T008 暂停计时和恢复计时', async () => {
  const store = new NotificationStore({ durationMs: 20, now: () => Date.now() })
  store.notify({ kind: 'info', message: '暂停测试' })
  store.pause()
  await wait(40)
  assert.equal(store.snapshot().length, 1)
  store.resume()
  await wait(40)
  assert.equal(store.snapshot().length, 0)
})

test('T008 每组最多保留 50 条，超出移除最旧的非错误消息', () => {
  const store = new NotificationStore({ durationMs: 1000, maxPerGroup: 3, now: () => Date.now() })
  store.notify({ kind: 'info', message: '1' })
  store.notify({ kind: 'info', message: '2' })
  store.notify({ kind: 'info', message: '3' })
  store.notify({ kind: 'info', message: '4' })
  const items = store.snapshot()[0].items
  assert.equal(items.length, 3)
  assert.deepEqual(items.map((item) => item.message), ['2', '3', '4'])
})
