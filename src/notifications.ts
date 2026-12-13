export type NotificationKind = 'success' | 'info' | 'warning' | 'error'

export type NotificationInput = {
  kind: NotificationKind
  message: string
  title?: string
}

export type AppNotification = {
  id: string
  kind: NotificationKind
  title: string
  message: string
  count: number
  createdAt: number
  durationMs: number | null
  expiresAt?: number
}

export type NotificationGroup = {
  kind: NotificationKind
  collapsed: boolean
  items: AppNotification[]
  count: number
  latest: AppNotification
}

type GroupState = {
  collapsed: boolean
  items: AppNotification[]
}

type TimerHandle = ReturnType<typeof setTimeout>

export type NotificationStoreOptions = {
  durationMs?: number
  maxPerGroup?: number
  dedupeWindowMs?: number
  now?: () => number
}

const KIND_ORDER: NotificationKind[] = ['error', 'warning', 'info', 'success']

export class NotificationStore {
  private readonly durationMs: number
  private readonly maxPerGroup: number
  private readonly dedupeWindowMs: number
  private readonly now: () => number
  private readonly groups = new Map<NotificationKind, GroupState>()
  private readonly timers = new Map<string, TimerHandle>()
  private readonly remaining = new Map<string, number>()
  private readonly listeners = new Set<() => void>()
  private sequence = 0
  private paused = false

  constructor(options: NotificationStoreOptions = {}) {
    this.durationMs = Math.max(1, options.durationMs ?? 3000)
    this.maxPerGroup = Math.max(1, options.maxPerGroup ?? 50)
    this.dedupeWindowMs = Math.max(0, options.dedupeWindowMs ?? 3000)
    this.now = options.now || (() => Date.now())
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  notify(input: NotificationInput): AppNotification {
    const kind = input.kind
    const message = String(input.message || '').trim() || String(input.title || '').trim() || '操作完成'
    const group = this.groups.get(kind) || { collapsed: kind !== 'error', items: [] }
    const now = this.now()
    const duplicate = group.items.find((item) =>
      item.message === message && now - item.createdAt <= this.dedupeWindowMs)

    if (duplicate) {
      duplicate.count += 1
      duplicate.createdAt = now
      if (kind !== 'error') {
        duplicate.expiresAt = now + this.durationMs
        this.schedule(duplicate.id, this.durationMs)
      }
      this.groups.set(kind, group)
      this.emit()
      return { ...duplicate }
    }

    const item: AppNotification = {
      id: `n-${now}-${++this.sequence}`,
      kind,
      title: String(input.title || '').trim(),
      message,
      count: 1,
      createdAt: now,
      durationMs: kind === 'error' ? null : this.durationMs,
    }
    group.items.push(item)
    if (kind === 'error') group.collapsed = false
    if (group.items.length > this.maxPerGroup) {
      const removed = group.items.shift()
      if (removed) this.clearTimer(removed.id)
    }
    this.groups.set(kind, group)
    if (kind !== 'error') this.schedule(item.id, this.durationMs)
    this.emit()
    return { ...item }
  }

  dismiss(id: string) {
    for (const [kind, group] of this.groups) {
      const index = group.items.findIndex((item) => item.id === id)
      if (index < 0) continue
      group.items.splice(index, 1)
      this.clearTimer(id)
      if (!group.items.length) this.groups.delete(kind)
      this.emit()
      return
    }
  }

  clear(kind?: NotificationKind) {
    if (kind) {
      const group = this.groups.get(kind)
      group?.items.forEach((item) => this.clearTimer(item.id))
      this.groups.delete(kind)
    } else {
      for (const group of this.groups.values()) {
        group.items.forEach((item) => this.clearTimer(item.id))
      }
      this.groups.clear()
    }
    this.emit()
  }

  toggleGroup(kind: NotificationKind) {
    const group = this.groups.get(kind)
    if (!group) return
    group.collapsed = !group.collapsed
    this.emit()
  }

  pause() {
    if (this.paused) return
    this.paused = true
    const now = this.now()
    for (const group of this.groups.values()) {
      for (const item of group.items) {
        if (item.durationMs == null) continue
        const remaining = Math.max(0, (item.expiresAt || now) - now)
        this.remaining.set(item.id, remaining)
        this.clearTimer(item.id)
        item.expiresAt = undefined
      }
    }
    this.emit()
  }

  resume() {
    if (!this.paused) return
    this.paused = false
    for (const group of this.groups.values()) {
      for (const item of group.items) {
        if (item.durationMs == null) continue
        const remaining = this.remaining.get(item.id) ?? item.durationMs
        this.remaining.delete(item.id)
        if (remaining <= 0) {
          this.dismiss(item.id)
          continue
        }
        item.expiresAt = this.now() + remaining
        this.schedule(item.id, remaining)
      }
    }
    this.emit()
  }

  snapshot(): NotificationGroup[] {
    const groups: NotificationGroup[] = []
    for (const kind of KIND_ORDER) {
      const group = this.groups.get(kind)
      if (!group || !group.items.length) continue
      const items = group.items.map((item) => ({ ...item }))
      groups.push({
        kind,
        collapsed: group.collapsed,
        items,
        count: items.reduce((sum, item) => sum + item.count, 0),
        latest: items[items.length - 1],
      })
    }
    return groups
  }

  private schedule(id: string, delay: number) {
    this.clearTimer(id)
    const timer = setTimeout(() => {
      this.timers.delete(id)
      this.dismiss(id)
    }, Math.max(0, delay))
    this.timers.set(id, timer)
  }

  private clearTimer(id: string) {
    const timer = this.timers.get(id)
    if (timer) clearTimeout(timer)
    this.timers.delete(id)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}

export const notifications = new NotificationStore()

export function notify(input: NotificationInput) {
  return notifications.notify(input)
}
