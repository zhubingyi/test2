import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'
import ResultPage from '../../src/pages/ResultPage.vue'
import { createAppStore, setAppStoreForTesting } from '../../src/stores/app'
import { useToast } from '../../src/composables/useToast'
import { MemoryStorage, fixedNow } from '../helpers'

const Stub = { template: '<div />' }

beforeAll(() => {
  if (typeof Element.prototype.scrollIntoView === 'function') {
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined)
  } else {
    Element.prototype.scrollIntoView = vi.fn()
  }
})

afterEach(() => {
  setAppStoreForTesting(null)
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function createResultRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/requirements/:id/result', component: ResultPage },
      { path: '/requirements/:id', component: Stub },
      { path: '/requirements/:id/score', component: Stub },
      { path: '/requirements/:id/edit', component: Stub },
      { path: '/requirements', component: Stub },
    ],
  })
}

describe('结果页', () => {
  it('已完成需求展示最终排名并可导出 Excel 文件名', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    setAppStoreForTesting(store)
    const router = createResultRouter()
    await router.push('/requirements/req-20261201-001/result')
    await router.isReady()
    const wrapper = mount(ResultPage, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()

    expect(wrapper.text()).toContain('最终排名')
    expect(wrapper.text()).toContain('华信科技')
    expect(wrapper.text()).toContain('88.40')

    let downloadName = ''
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:mock')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download
    })

    const exportButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('导出 Excel'))!
    await exportButton.trigger('click')
    await flushPromises()

    await vi.waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledTimes(1)
    })
    expect(createObjectURL.mock.calls[0]![0]).toBeInstanceOf(Blob)
    expect(downloadName).toMatch(/^采购评分表_PR-20261201-001_\d{8}\.xlsx$/)
    const { toasts } = useToast()
    expect(toasts.some((toast) => toast.message.includes('采购评分表_PR-20261201-001'))).toBe(true)
    expect(store.findRequirement('req-20261201-001')!.status).toBe('completed')
    wrapper.unmount()
  })

  it('待复核审核人可退回修改，复核意见必填', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    store.setRole('reviewer')
    setAppStoreForTesting(store)
    const router = createResultRouter()
    await router.push('/requirements/req-20261205-001/result')
    await router.isReady()
    const wrapper = mount(ResultPage, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()

    const returnButton = wrapper
      .findAll('button')
      .find((button) => button.text() === '退回修改')!
    await returnButton.trigger('click')
    await nextTick()
    expect(document.body.textContent).toContain('退回修改')

    const confirmButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '确认退回',
    ) as HTMLButtonElement
    expect(confirmButton).toBeTruthy()
    confirmButton.click()
    await flushPromises()
    expect(store.findRequirement('req-20261205-001')!.status).toBe('pending_review')

    const textarea = document.querySelector<HTMLTextAreaElement>('#return-comment')!
    textarea.value = '请补充容灾说明'
    textarea.dispatchEvent(new Event('input'))
    await nextTick()
    confirmButton.click()
    await flushPromises()
    const result = store.findRequirement('req-20261205-001')!
    expect(result.status).toBe('scoring')
    expect(result.lastReturnReason).toBe('请补充容灾说明')
    wrapper.unmount()
  })
})
