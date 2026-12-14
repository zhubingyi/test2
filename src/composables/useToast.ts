import { reactive } from 'vue'

export type ToastType = 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  message: string
  type: ToastType
  closable: boolean
}

const toasts = reactive<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let sequence = 0

export function removeToast(id: number): void {
  const index = toasts.findIndex((toast) => toast.id === id)
  if (index >= 0) toasts.splice(index, 1)
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

export function pushToast(
  message: string,
  type: ToastType = 'success',
  options: { duration?: number } = {},
): number {
  const existing = toasts.find((toast) => toast.message === message && toast.type === type)
  if (existing) return existing.id
  const id = (sequence += 1)
  const closable = type === 'error'
  toasts.push({ id, message, type, closable })
  if (type !== 'error') {
    const duration = options.duration ?? 3000
    const timer = setTimeout(() => removeToast(id), duration)
    timers.set(id, timer)
  }
  return id
}

export function useToast() {
  return { toasts, pushToast, removeToast }
}

/** 写操作反馈：未持久化时明确告知会丢失，而不是显示普通成功。 */
export function notifyStored(message: string, persisted?: boolean): void {
  if (persisted === false) {
    pushToast(`${message}，但数据未能写入本地存储，刷新后将丢失。`, 'error')
  } else {
    pushToast(message)
  }
}
