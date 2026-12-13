<script setup lang="ts">
import type { NotificationKind } from '../notifications'
import { useNotifications } from '../useNotifications'

const { groups, notifications } = useNotifications()

const labels: Record<NotificationKind, string> = {
  success: '已完成',
  info: '提示',
  warning: '注意',
  error: '需要处理',
}

function toggle(kind: NotificationKind) {
  notifications.toggleGroup(kind)
}

function dismiss(id: string) {
  notifications.dismiss(id)
}

function clearErrors() {
  notifications.clear('error')
}
</script>

<template>
  <div
    class="notification-center fixed right-6 top-20 z-[320] flex w-[380px] max-w-[calc(100vw-2rem)] flex-col gap-2.5 max-sm:left-4 max-sm:right-4 max-sm:w-auto"
    aria-label="消息通知"
    @mouseenter="notifications.pause()"
    @mouseleave="notifications.resume()"
    @focusin="notifications.pause()"
    @focusout="notifications.resume()"
  >
    <section
      v-for="group in groups"
      :key="group.kind"
      class="notification-group"
      :class="`notification-group--${group.kind}`"
      :data-notification-kind="group.kind"
      :role="group.kind === 'error' ? 'alert' : 'status'"
      :aria-live="group.kind === 'error' ? 'assertive' : 'polite'"
    >
      <article
        v-if="group.items.length === 1"
        class="notification-card"
        :data-notification-message="group.items[0].message"
        tabindex="0"
        @keydown.esc.prevent="dismiss(group.items[0].id)"
      >
        <span class="notification-icon" aria-hidden="true">
          <svg v-if="group.kind === 'success'" viewBox="0 0 20 20" fill="none">
            <path d="M4.5 10.5l3.2 3.2 7.8-8" />
          </svg>
          <svg v-else-if="group.kind === 'info'" viewBox="0 0 20 20" fill="none">
            <circle cx="10" cy="10" r="6.5" />
            <path d="M10 9v4.5M10 6.5h.01" />
          </svg>
          <svg v-else-if="group.kind === 'warning'" viewBox="0 0 20 20" fill="none">
            <path d="M10 3.4l7 12.8H3z" />
            <path d="M10 7.8v4.1M10 14.6h.01" />
          </svg>
          <svg v-else viewBox="0 0 20 20" fill="none">
            <circle cx="10" cy="10" r="6.5" />
            <path d="M10 6.2v4.6M10 13.8h.01" />
          </svg>
        </span>
        <span class="notification-body">
          <span class="notification-meta">
            <span class="notification-label">{{ labels[group.kind] }}</span>
            <span v-if="group.items[0].count > 1" class="notification-count">{{ group.items[0].count }} 次</span>
          </span>
          <span v-if="group.items[0].title" class="notification-title">{{ group.items[0].title }}</span>
          <span class="notification-message">{{ group.items[0].message }}</span>
        </span>
        <button
          type="button"
          class="notification-close"
          aria-label="关闭这条消息"
          @click="dismiss(group.items[0].id)"
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
        </button>
      </article>

      <template v-else>
        <button
          v-if="group.collapsed"
          type="button"
          class="notification-card notification-summary"
          :aria-expanded="false"
          :aria-label="`${labels[group.kind]}，${group.count} 条消息，点击展开`"
          @click="toggle(group.kind)"
        >
          <span class="notification-icon" aria-hidden="true">
            <svg v-if="group.kind === 'success'" viewBox="0 0 20 20" fill="none">
              <path d="M4.5 10.5l3.2 3.2 7.8-8" />
            </svg>
            <svg v-else-if="group.kind === 'info'" viewBox="0 0 20 20" fill="none">
              <circle cx="10" cy="10" r="6.5" />
              <path d="M10 9v4.5M10 6.5h.01" />
            </svg>
            <svg v-else-if="group.kind === 'warning'" viewBox="0 0 20 20" fill="none">
              <path d="M10 3.4l7 12.8H3z" />
              <path d="M10 7.8v4.1M10 14.6h.01" />
            </svg>
            <svg v-else viewBox="0 0 20 20" fill="none">
              <circle cx="10" cy="10" r="6.5" />
              <path d="M10 6.2v4.6M10 13.8h.01" />
            </svg>
          </span>
          <span class="notification-body">
            <span class="notification-meta">
              <span class="notification-label">{{ labels[group.kind] }}</span>
              <span class="notification-count">{{ group.count }} 条</span>
            </span>
            <span class="notification-title notification-summary-text">{{ group.latest.title || group.latest.message }}</span>
          </span>
          <span class="notification-chevron" aria-hidden="true">
            <svg viewBox="0 0 16 16" fill="none"><path d="M4 6l4 4 4-4" /></svg>
          </span>
        </button>

        <template v-else>
          <div class="notification-group-head">
            <span class="notification-group-heading">
              <span class="notification-label">{{ labels[group.kind] }}</span>
              <span class="notification-count">{{ group.count }} 条</span>
            </span>
            <button type="button" class="notification-collapse" @click="toggle(group.kind)">收起</button>
          </div>
          <div :id="`notification-items-${group.kind}`" class="notification-items">
            <article
              v-for="item in group.items"
              :key="item.id"
              class="notification-card"
              :data-notification-message="item.message"
              tabindex="0"
              @keydown.esc.prevent="dismiss(item.id)"
            >
              <span class="notification-icon" aria-hidden="true">
                <svg v-if="group.kind === 'success'" viewBox="0 0 20 20" fill="none">
                  <path d="M4.5 10.5l3.2 3.2 7.8-8" />
                </svg>
                <svg v-else-if="group.kind === 'info'" viewBox="0 0 20 20" fill="none">
                  <circle cx="10" cy="10" r="6.5" />
                  <path d="M10 9v4.5M10 6.5h.01" />
                </svg>
                <svg v-else-if="group.kind === 'warning'" viewBox="0 0 20 20" fill="none">
                  <path d="M10 3.4l7 12.8H3z" />
                  <path d="M10 7.8v4.1M10 14.6h.01" />
                </svg>
                <svg v-else viewBox="0 0 20 20" fill="none">
                  <circle cx="10" cy="10" r="6.5" />
                  <path d="M10 6.2v4.6M10 13.8h.01" />
                </svg>
              </span>
              <span class="notification-body">
                <span class="notification-meta">
                  <span class="notification-label">{{ labels[group.kind] }}</span>
                  <span v-if="item.count > 1" class="notification-count">{{ item.count }} 次</span>
                </span>
                <span v-if="item.title" class="notification-title">{{ item.title }}</span>
                <span class="notification-message">{{ item.message }}</span>
              </span>
              <button type="button" class="notification-close" aria-label="关闭这条消息" @click="dismiss(item.id)">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
              </button>
            </article>
          </div>
          <button v-if="group.kind === 'error'" type="button" class="notification-clear" @click="clearErrors">
            清空错误
          </button>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.notification-center {
  pointer-events: none;
  max-height: calc(100vh - 6rem);
  overflow-y: auto;
  scrollbar-width: thin;
}

.notification-center > * {
  pointer-events: auto;
}

.notification-group {
  --tone: #4f46e5;
  --tone-bg: #eef2ff;
  --tone-border: #dce3f2;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.notification-group--success {
  --tone: #047857;
  --tone-bg: #ecfdf5;
  --tone-border: #d1fae5;
}

.notification-group--info {
  --tone: #4338ca;
  --tone-bg: #eef2ff;
  --tone-border: #dce3f2;
}

.notification-group--warning {
  --tone: #b45309;
  --tone-bg: #fffbeb;
  --tone-border: #fde68a;
}

.notification-group--error {
  --tone: #be123c;
  --tone-bg: #fff1f3;
  --tone-border: #f6d4dc;
}

.notification-card,
.notification-summary {
  appearance: none;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 12px 12px 12px 13px;
  border: 0.5px solid var(--tone-border);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.98);
  color: #0f172a;
  text-align: left;
  box-shadow:
    0 12px 32px -14px rgba(15, 23, 42, 0.24),
    0 2px 6px rgba(15, 23, 42, 0.04);
  animation: notification-in 180ms ease-out both;
}

.notification-summary {
  cursor: pointer;
  align-items: center;
  transition: background-color 160ms ease-out;
}

.notification-summary:hover {
  background: #fbfcfe;
}

.notification-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  border-radius: 9px;
  background: var(--tone-bg);
  color: var(--tone);
}

.notification-icon svg {
  width: 17px;
  height: 17px;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.notification-body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
  padding-top: 1px;
}

.notification-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 16px;
}

.notification-label {
  color: var(--tone);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
}

.notification-count {
  border-radius: 4px;
  background: #f1f5f9;
  padding: 1px 4px;
  color: #64748b;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
}

.notification-title {
  display: -webkit-box;
  overflow: hidden;
  color: #0f172a;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.notification-message {
  color: #475569;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.notification-summary-text {
  margin-top: 1px;
}

.notification-close,
.notification-collapse {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  transition:
    background-color 160ms ease-out,
    color 160ms ease-out;
}

.notification-close {
  width: 24px;
  height: 24px;
  margin: -2px -2px 0 0;
  border-radius: 7px;
}

.notification-close svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
}

.notification-close:hover {
  background: #f1f5f9;
  color: #475569;
}

.notification-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  color: #94a3b8;
}

.notification-chevron svg {
  width: 15px;
  height: 15px;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.notification-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 5px 0 7px;
}

.notification-group-heading {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.notification-collapse {
  padding: 2px 4px;
  border-radius: 5px;
  color: #64748b;
  font-size: 12px;
  line-height: 1.4;
}

.notification-collapse:hover {
  background: #f1f5f9;
  color: #334155;
}

.notification-items {
  display: flex;
  max-height: min(50vh, 420px);
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  padding: 1px 2px 1px 0;
  scrollbar-width: thin;
}

.notification-clear {
  align-self: flex-end;
  margin-top: 1px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  padding: 3px 6px;
  color: var(--tone);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.notification-clear:hover {
  background: var(--tone-bg);
}

.notification-card:focus-visible,
.notification-summary:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px #fff,
    0 0 0 4px var(--tone),
    0 12px 32px -14px rgba(15, 23, 42, 0.24);
}

.notification-close:focus-visible,
.notification-collapse:focus-visible,
.notification-clear:focus-visible {
  outline: 2px solid var(--tone);
  outline-offset: 2px;
}

@keyframes notification-in {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.99);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .notification-card,
  .notification-summary {
    animation: none;
  }
}
</style>
