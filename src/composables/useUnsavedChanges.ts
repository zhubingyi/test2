import { onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { confirmAction } from './useConfirm'

type DirtyChecker = () => boolean

let dirtyChecker: DirtyChecker | null = null
let dirtyMessage = '当前有未保存的修改，确定离开吗？'

/** 供顶部角色切换等全局入口调用。 */
export function hasUnsavedChanges(): boolean {
  return dirtyChecker ? dirtyChecker() : false
}

export function getUnsavedMessage(): string {
  return dirtyMessage
}

export function registerUnsavedGuard(checker: DirtyChecker, message?: string): void {
  dirtyChecker = checker
  if (message) dirtyMessage = message
}

export function unregisterUnsavedGuard(checker: DirtyChecker): void {
  if (dirtyChecker === checker) dirtyChecker = null
}

export async function confirmDiscardChanges(
  message = dirtyMessage,
  title = '放弃未保存的修改？',
): Promise<boolean> {
  if (!hasUnsavedChanges()) return true
  return confirmAction({
    title,
    message,
    detail: '选择“放弃修改”后，本次未保存的输入将丢失。',
    confirmText: '放弃修改',
    cancelText: '继续编辑',
    danger: true,
  })
}

/** 页面表单/评分使用：路由离开、刷新关闭、角色切换前都会提示。 */
export function useUnsavedChanges(isDirty: DirtyChecker, message?: string): void {
  const checker = () => isDirty()
  registerUnsavedGuard(checker, message)

  onBeforeRouteLeave(async () => {
    if (!isDirty()) return true
    return confirmDiscardChanges(message)
  })

  function beforeUnload(event: BeforeUnloadEvent): void {
    if (!isDirty()) return
    event.preventDefault()
    event.returnValue = ''
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', beforeUnload)
  }

  onBeforeUnmount(() => {
    unregisterUnsavedGuard(checker)
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', beforeUnload)
    }
  })
}

/** 角色切换确认放弃后，通知页面丢弃本地草稿。 */
export const discardSignal = ref(0)

export function signalDiscardUnsaved(): void {
  discardSignal.value += 1
}

export function useDiscardSignal(handler: () => void): void {
  watch(discardSignal, () => handler())
}
