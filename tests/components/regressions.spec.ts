import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent, nextTick, ref, type Component } from 'vue'
import App from '../../src/App.vue'
import router from '../../src/router'
import BaseDialog from '../../src/components/BaseDialog.vue'
import ResultPage from '../../src/pages/ResultPage.vue'
import TemplatesPage from '../../src/pages/TemplatesPage.vue'
import RequirementDetailPage from '../../src/pages/RequirementDetailPage.vue'
import { createAppStore, setAppStoreForTesting } from '../../src/stores/app'
import { MemoryStorage, fixedNow } from '../helpers'
import { draftsFrom } from '../storeHelpers'

const Stub = { template: '<div />' }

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

enableAutoUnmount(afterEach)

afterEach(() => {
  setAppStoreForTesting(null)
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function createPageRouter(path: string, component: Component) {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path, component },
      { path: '/requirements/:id/edit', component: Stub },
      { path: '/requirements/:id/score', component: Stub },
      { path: '/requirements/:id/result', component: Stub },
      { path: '/requirements/:id', component: Stub },
      { path: '/requirements', component: Stub },
      { path: '/templates/new', component: Stub },
      { path: '/templates/:id/edit', component: Stub },
      { path: '/templates', component: Stub },
    ],
  })
}

function buttonByText(selector: string, text: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>(selector)).find(
    (item) => item.textContent?.trim() === text,
  )
  if (!button) throw new Error(`未找到按钮：${text}`)
  return button
}

describe('评审 R-01：对话框不叠加重复 landmark', () => {
  it('对话框头部和底部使用非 landmark 容器', async () => {
    const Host = defineComponent({
      components: { BaseDialog },
      setup: () => ({ open: ref(true) }),
      template: `
        <BaseDialog :open="open" title="测试对话框" @close="open = false">
          <p>内容</p>
          <template #footer><button type="button">确定</button></template>
        </BaseDialog>
      `,
    })
    const wrapper = mount(Host, { attachTo: document.body })
    await nextTick()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.querySelectorAll('header, footer')).toHaveLength(0)
    wrapper.unmount()
  })
})

describe('评审 R-02：退回校验失败后的焦点与播报', () => {
  it('空复核意见被拒绝，错误带 role=alert 且焦点回到输入框', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    store.setRole('reviewer')
    setAppStoreForTesting(store)
    const testRouter = createPageRouter('/requirements/:id/result', ResultPage)
    await testRouter.push('/requirements/req-20261205-001/result')
    await testRouter.isReady()
    const wrapper = mount(ResultPage, {
      global: { plugins: [testRouter] },
      attachTo: document.body,
    })
    await nextTick()

    buttonByText('.page-header__actions button, .page-header__actions a', '退回修改').click()
    await nextTick()
    buttonByText('.dialog__footer button', '确认退回').click()
    await flushPromises()
    await nextTick()

    expect(store.findRequirement('req-20261205-001')!.status).toBe('pending_review')
    expect(document.activeElement?.id).toBe('return-comment')
    const error = document.querySelector('#return-error')
    expect(error?.getAttribute('role')).toBe('alert')
    wrapper.unmount()
  })
})

describe('评审 R-03：复核人未修改时不标记调整人', () => {
  it('仅对实际变化的供应商标记复核人，未修改时保留原状态', () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    store.setRole('reviewer')
    const requirement = store.findRequirement('req-20261205-001')!
    expect(requirement.suppliers.every((supplier) => supplier.scoreUpdatedBy == null)).toBe(true)

    const unchanged = store.saveScores(requirement.id, draftsFrom(requirement))
    expect(unchanged.ok).toBe(true)
    const afterUnchanged = store.findRequirement('req-20261205-001')!
    expect(afterUnchanged.suppliers.every((supplier) => supplier.scoreUpdatedBy == null)).toBe(true)

    const changedDrafts = draftsFrom(afterUnchanged)
    const dimensionId = afterUnchanged.templateSnapshot!.dimensions[0]!.id
    changedDrafts[0]!.scores[dimensionId] = '99'
    expect(store.saveScores(requirement.id, changedDrafts).ok).toBe(true)
    const afterChanged = store.findRequirement('req-20261205-001')!
    expect(afterChanged.suppliers[0]!.scoreUpdatedBy).toBe('reviewer')
    expect(afterChanged.suppliers[1]!.scoreUpdatedBy).toBeUndefined()
  })
})

describe('评审 R-04：重置演示数据与未保存修改的顺序', () => {
  it('有未保存表单时先确认放弃修改，确认后重置并导航，不再二次询问', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    setAppStoreForTesting(store)
    await router.push('/requirements/new')
    await router.isReady()
    const wrapper = mount(App, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await flushPromises()
    await nextTick()

    const name = document.querySelector<HTMLInputElement>('#field-name')!
    name.value = '未保存的需求草稿'
    name.dispatchEvent(new Event('input'))
    await nextTick()

    buttonByText('.app-header__actions > button', '帮助 / 关于').click()
    await nextTick()
    buttonByText('.dialog__footer button', '重置演示数据').click()
    await flushPromises()
    await nextTick()

    expect(document.body.textContent).toContain('重置演示数据')

    buttonByText('.dialog__footer button', '重置演示数据').click()
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/requirements')
    expect(store.state.data.requirements).toHaveLength(5)
    expect(document.body.textContent).not.toContain('放弃未保存的修改？')
    wrapper.unmount()
  })
})

describe('评审 R-05：可横向滚动表格显示提示', () => {
  it('模板列表、需求详情与结果排名均提供可见提示', async () => {
    const store = createAppStore(new MemoryStorage(), fixedNow())
    setAppStoreForTesting(store)

    const templatesRouter = createPageRouter('/templates', TemplatesPage)
    await templatesRouter.push('/templates')
    await templatesRouter.isReady()
    const templates = mount(TemplatesPage, {
      global: { plugins: [templatesRouter] },
      attachTo: document.body,
    })
    await nextTick()
    expect(templates.find('.table-hint').exists()).toBe(true)
    templates.unmount()

    const detailRouter = createPageRouter('/requirements/:id', RequirementDetailPage)
    await detailRouter.push('/requirements/req-20261201-001')
    await detailRouter.isReady()
    const detail = mount(RequirementDetailPage, {
      global: { plugins: [detailRouter] },
      attachTo: document.body,
    })
    await nextTick()
    expect(detail.findAll('.table-hint').length).toBeGreaterThanOrEqual(2)
    detail.unmount()

    const resultRouter = createPageRouter('/requirements/:id/result', ResultPage)
    await resultRouter.push('/requirements/req-20261201-001/result')
    await resultRouter.isReady()
    const result = mount(ResultPage, {
      global: { plugins: [resultRouter] },
      attachTo: document.body,
    })
    await nextTick()
    expect(result.findAll('.table-hint').length).toBeGreaterThanOrEqual(2)
    result.unmount()
  })
})

describe('AC-24：对话框焦点管理', () => {
  it('打开后焦点进入对话框，Esc 关闭并回到触发按钮', async () => {
    const Host = defineComponent({
      components: { BaseDialog },
      setup() {
        const open = ref(false)
        return { open }
      },
      template: `
        <button id="trigger" type="button" @click="open = true">打开</button>
        <BaseDialog :open="open" title="焦点测试" @close="open = false">
          <button id="inside" type="button" data-autofocus>内部按钮</button>
        </BaseDialog>
      `,
    })
    const wrapper = mount(Host, { attachTo: document.body })
    const trigger = document.querySelector<HTMLButtonElement>('#trigger')!
    trigger.focus()
    trigger.click()
    await nextTick()
    await nextTick()
    expect(document.activeElement?.id).toBe('inside')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    await nextTick()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement?.id).toBe('trigger')
    wrapper.unmount()
  })
})
