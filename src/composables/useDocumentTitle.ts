import { watchEffect } from 'vue'

const APP_NAME = '采购审核工作台'

export function useDocumentTitle(title: () => string): void {
  watchEffect(() => {
    if (typeof document === 'undefined') return
    const value = title()
    document.title = value ? `${value} · ${APP_NAME}` : APP_NAME
  })
}
