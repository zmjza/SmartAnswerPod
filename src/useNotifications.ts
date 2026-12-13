import { onMounted, onUnmounted, ref } from 'vue'
import { notifications, type NotificationGroup } from './notifications'

export function useNotifications() {
  const groups = ref<NotificationGroup[]>(notifications.snapshot())
  let off: (() => void) | undefined

  const sync = () => {
    groups.value = notifications.snapshot()
  }

  onMounted(() => {
    off = notifications.subscribe(sync)
    sync()
  })
  onUnmounted(() => off?.())

  return { groups, notifications }
}
