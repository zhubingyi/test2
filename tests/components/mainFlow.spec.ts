import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import App from '../../src/App.vue'
import router from '../../src/router'
import { createAppStore, setAppStoreForTesting } from '../../src/stores/app'
import { useToast } from '../../src/composables/useToast'
import { MemoryStorage, fixedNow } from '../helpers'

function buttonByText(selector: string, text: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>(selector)).find(
    (item) => item.textContent?.trim() === text,
  )
  if (!button) throw new Error(`未找到按钮：${text}`)
  return button
}

beforeAll(() => {
  Object.defineProperty(window, 'scrollTo', {
    value: vi.fn(),
    writable: true,
    configurable: true,
  })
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

describe('主流程端到端（页面级编排）', () => {
  it('录入需求 → 逐项打分 → 提交复核 → 审核人确认完成 → 导出 Excel', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    setAppStoreForTesting(store)
    await router.push('/requirements')
    await router.isReady()
    const wrapper = mount(App, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await flushPromises()
    await nextTick()

    // 1. 新建需求
    const newLink = wrapper.findAll('a').find((link) => link.text() === '新建需求')
    expect(newLink).toBeTruthy()
    await newLink!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/requirements/new')

    await wrapper.find('#field-name').setValue('端到端测试采购需求')
    await wrapper.find('#field-department').setValue('采购管理部')
    await wrapper.find('#field-owner').setValue('测试负责人')
    await wrapper.find('#field-budget').setValue('500000.00')
    await wrapper.find('#field-expectedDeliveryDate').setValue('2027-06-30')
    await wrapper.find('#field-description').setValue('这是端到端测试使用的采购需求说明，满足十个字。')

    await wrapper.find('#supplier-add').trigger('click')
    await nextTick()
    await wrapper.find('#supplier-add').trigger('click')
    await nextTick()
    const supplierNames = wrapper.findAll('.supplier-editor__name input')
    expect(supplierNames).toHaveLength(2)
    await supplierNames[0]!.setValue('测试供应商甲')
    await supplierNames[1]!.setValue('测试供应商乙')

    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await nextTick()

    const created = store.state.data.requirements.find(
      (requirement) => requirement.name === '端到端测试采购需求',
    )
    expect(created).toBeTruthy()
    expect(store.state.data.requirements).toHaveLength(6)
    expect(created!.status).toBe('draft')
    expect(created!.code).toMatch(/^PR-20261214-\d{3}$/)
    expect(router.currentRoute.value.path).toBe(`/requirements/${created!.id}`)

    // 2. 开始评分并固化模板快照
    buttonByText('.page-header__actions button', '开始评分').click()
    await flushPromises()
    await nextTick()
    expect(store.findRequirement(created!.id)!.status).toBe('scoring')
    expect(store.findRequirement(created!.id)!.templateSnapshot?.dimensions).toHaveLength(4)
    expect(router.currentRoute.value.path).toBe(`/requirements/${created!.id}/score`)

    // 3. 两家供应商逐项打分，校验实时加权总分
    const firstScores = ['80', '90', '70', '100']
    const firstInputs = wrapper.findAll('.score-card__input')
    expect(firstInputs).toHaveLength(4)
    for (let index = 0; index < firstScores.length; index += 1) {
      await firstInputs[index]!.setValue(firstScores[index]!)
    }
    await wrapper.find('textarea').setValue('甲供应商评分依据完整，同意进入复核。')
    expect(wrapper.find('.score-total').text()).toBe('84.00')

    const tabs = wrapper.findAll('.supplier-tab')
    expect(tabs).toHaveLength(2)
    await tabs[1]!.trigger('click')
    await nextTick()
    buttonByText('.dialog__footer button', '继续切换').click()
    await flushPromises()
    await nextTick()

    const secondScores = ['85', '80', '90', '75']
    const secondInputs = wrapper.findAll('.score-card__input')
    for (let index = 0; index < secondScores.length; index += 1) {
      await secondInputs[index]!.setValue(secondScores[index]!)
    }
    await wrapper.find('textarea').setValue('乙供应商报价合理，交付方案可行。')
    expect(wrapper.find('.score-total').text()).toBe('83.00')

    buttonByText('.score-summary__actions button', '保存评分').click()
    await flushPromises()
    const saved = store.findRequirement(created!.id)!
    expect(saved.status).toBe('scoring')
    expect(saved.suppliers).toHaveLength(2)
    expect(Object.keys(saved.suppliers[0]!.scores)).toHaveLength(4)

    // 4. 提交复核
    buttonByText('.score-summary__actions button', '提交复核').click()
    await flushPromises()
    await nextTick()
    buttonByText('.dialog__footer button', '提交复核').click()
    await flushPromises()
    await nextTick()
    expect(store.findRequirement(created!.id)!.status).toBe('pending_review')
    expect(router.currentRoute.value.path).toBe(`/requirements/${created!.id}/result`)

    // 5. 切换为审核人并确认完成
    buttonByText('.role-switch__button', '审核人').click()
    await flushPromises()
    await nextTick()
    expect(store.state.role).toBe('reviewer')
    expect(wrapper.text()).toContain('待复核排名')

    buttonByText('.page-header__actions button', '确认完成').click()
    await flushPromises()
    await nextTick()
    buttonByText('.dialog__footer button', '确认完成').click()
    await flushPromises()
    await nextTick()
    const completed = store.findRequirement(created!.id)!
    expect(completed.status).toBe('completed')
    expect(completed.reviewedBy).toBe('reviewer')
    expect(completed.reviewedAt).toBeTruthy()

    // 6. 导出 Excel（jsdom 中验证 Blob 与文件名，不打开桌面 Excel）
    let downloadName = ''
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:e2e')
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download
    })

    buttonByText('.page-header__actions button', '导出 Excel').click()
    await flushPromises()
    await vi.waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledTimes(1)
    })
    expect(createObjectURL.mock.calls[0]![0]).toBeInstanceOf(Blob)
    expect(downloadName).toMatch(
      new RegExp(`^采购评分表_${completed.code.replace(/-/g, '\\-')}_\\d{8}\\.xlsx$`),
    )
    const { toasts } = useToast()
    expect(toasts.some((toast) => toast.message.includes(completed.code))).toBe(true)

    wrapper.unmount()
  })
})
