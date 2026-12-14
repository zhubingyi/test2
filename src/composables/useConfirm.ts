import { reactive } from 'vue'

export interface ConfirmOptions {
  title: string
  message: string
  detail?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

interface ConfirmState extends ConfirmOptions {
  open: boolean
  resolve: ((value: boolean) => void) | null
}

const state = reactive<ConfirmState>({
  open: false,
  title: '',
  message: '',
  confirmText: '确认',
  cancelText: '取消',
  danger: false,
  resolve: null,
})

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (state.resolve) {
    const previous = state.resolve
    state.resolve = null
    previous(false)
  }
  Object.assign(state, {
    open: true,
    title: options.title,
    message: options.message,
    detail: options.detail,
    confirmText: options.confirmText ?? '确认',
    cancelText: options.cancelText ?? '取消',
    danger: options.danger ?? false,
    resolve: null,
  })
  return new Promise<boolean>((resolve) => {
    state.resolve = resolve
  })
}

export function resolveConfirm(value: boolean): void {
  const resolve = state.resolve
  state.resolve = null
  state.open = false
  if (resolve) resolve(value)
}

export function useConfirm() {
  return { state, confirmAction, resolveConfirm }
}
