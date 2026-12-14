import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import { defineComponent, nextTick, type Component } from 'vue'
import RequirementsListPage from '../../src/pages/RequirementsListPage.vue'
import RequirementFormPage from '../../src/pages/RequirementFormPage.vue'
import ScorePage from '../../src/pages/ScorePage.vue'
import { createAppStore, setAppStoreForTesting } from '../../src/stores/app'
import { MemoryStorage, fixedNow } from '../helpers'
import { createSeedData } from '../../src/data/seed'

const Stub = { template: '<div />' }
const Host = defineComponent({ template: '<RouterView />' })

function createTestRouter(primaryPath: string, page: Component): Router {
  const otherPaths = [
    '/requirements',
    '/requirements/new',
    '/requirements/:id',
    '/requirements/:id/edit',
    '/requirements/:id/score',
    '/requirements/:id/result',
    '/templates',
    '/templates/new',
    '/templates/:id/edit',
  ].filter((path) => path !== primaryPath)
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: primaryPath, component: page },
      ...otherPaths.map((path) => ({ path, component: Stub })),
      { path: '/:pathMatch(.*)*', component: Stub },
    ],
  })
}

function freshStore() {
  const store = createAppStore(new MemoryStorage(), fixedNow())
  setAppStoreForTesting(store)
  return store
}

beforeAll(() => {
  Object.defineProperty(window, 'scrollTo', {
    value: vi.fn(),
    writable: true,
    configurable: true,
  })
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn()
  } else {
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined)
  }
})

afterEach(() => {
  setAppStoreForTesting(null)
  document.body.innerHTML = ''
})

describe('采购需求列表组件', () => {
  it('渲染 5 条种子需求，并支持搜索、筛选、空状态与排序 aria-sort', async () => {
    freshStore()
    const router = createTestRouter('/requirements', RequirementsListPage)
    await router.push('/requirements')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()

    expect(wrapper.findAll('tbody tr')).toHaveLength(5)
    expect(wrapper.text()).toContain('办公电脑及外设采购')
    expect(wrapper.text()).toContain('共 5 条')

    const search = wrapper.find('#requirement-search')
    await search.setValue('云服务')
    await new Promise((resolve) => setTimeout(resolve, 260))
    await nextTick()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('年度云服务续费')

    await search.setValue('不存在的关键词')
    await new Promise((resolve) => setTimeout(resolve, 260))
    await nextTick()
    expect(wrapper.text()).toContain('未找到匹配的采购需求')
    expect(wrapper.text()).toContain('清空筛选')

    await wrapper.find('.empty-state__actions .btn').trigger('click')
    await nextTick()
    expect(wrapper.findAll('tbody tr')).toHaveLength(5)

    const statusSelect = wrapper.find('#status-filter')
    await statusSelect.setValue('pending_review')
    await nextTick()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('年度云服务续费')

    await statusSelect.setValue('all')
    await nextTick()
    const budgetButton = wrapper
      .findAll('.th-sort')
      .find((button) => button.text().includes('预算金额'))!
    const th = budgetButton.element.closest('th')!
    expect(th.getAttribute('aria-sort')).toBe('none')
    await budgetButton.trigger('click')
    expect(th.getAttribute('aria-sort')).toBe('descending')
    await budgetButton.trigger('click')
    expect(th.getAttribute('aria-sort')).toBe('ascending')

    wrapper.unmount()
  })

  it('审核人看到只读列表，不显示新建/编辑入口', async () => {
    const store = freshStore()
    store.setRole('reviewer')
    const router = createTestRouter('/requirements', RequirementsListPage)
    await router.push('/requirements')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()
    expect(wrapper.text()).not.toContain('新建需求')
    expect(wrapper.text()).not.toContain('编辑')
    expect(wrapper.text()).toContain('复核评分')
    wrapper.unmount()
  })
})

describe('采购需求表单组件', () => {
  it('空表单提交显示错误摘要、内联错误并聚焦第一个错误字段', async () => {
    const store = freshStore()
    expect(store.state.data.requirements).toHaveLength(5)
    const router = createTestRouter('/requirements/new', RequirementFormPage)
    await router.push('/requirements/new')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await nextTick()

    expect(wrapper.find('.error-summary').exists()).toBe(true)
    expect(wrapper.find('.error-summary').text()).toContain('请输入 2–50 字的需求名称')
    expect(wrapper.find('#field-name').attributes('aria-invalid')).toBe('true')
    expect(document.activeElement?.id).toBe('field-name')
    expect(store.state.data.requirements).toHaveLength(5)
    wrapper.unmount()
  })

  it('审核人访问新建表单显示无权限面板', async () => {
    const store = freshStore()
    store.setRole('reviewer')
    const router = createTestRouter('/requirements/new', RequirementFormPage)
    await router.push('/requirements/new')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()
    expect(wrapper.text()).toContain('无权限编辑采购需求')
    expect(wrapper.find('form').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('评分表组件', () => {
  it('实时计算加权总分，未完成供应商给出提交禁用原因', async () => {
    freshStore()
    const router = createTestRouter('/requirements/:id/score', ScorePage)
    await router.push('/requirements/req-20261210-001/score')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()

    expect(wrapper.find('.score-total').text()).toBe('87.70')
    const inputs = wrapper.findAll('.score-card__input')
    expect(inputs).toHaveLength(4)
    await inputs[0]!.setValue('80')
    await nextTick()
    expect(wrapper.find('.score-total').text()).toBe('83.70')

    expect(wrapper.text()).toContain('青禾生态')
    expect(wrapper.find('.reason-list').text()).toContain('服务响应')
    const submitButton = wrapper
      .findAll('button')
      .find((button) => button.text() === '提交复核')!
    expect(submitButton.attributes('disabled')).toBeDefined()

    wrapper.unmount()
  })

  it('保存评分写入本地存储并同步到 store', async () => {
    const store = freshStore()
    const router = createTestRouter('/requirements/:id/score', ScorePage)
    await router.push('/requirements/req-20261210-001/score')
    await router.isReady()
    const wrapper = mount(Host, {
      global: { plugins: [router] },
      attachTo: document.body,
    })
    await nextTick()
    await wrapper.findAll('.score-card__input')[0]!.setValue('80')
    await nextTick()
    const saveButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('保存评分'))!
    await saveButton.trigger('click')
    await flushPromises()
    const requirement = store.findRequirement('req-20261210-001')!
    expect(requirement.suppliers[0]!.scores['dim-tech']).toBe(80)
    expect(requirement.suppliers[0]!.scores['dim-price-svc']).toBe(85)
    wrapper.unmount()
  })
})
