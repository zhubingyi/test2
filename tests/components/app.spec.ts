import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import App from '../../src/App.vue'
import router from '../../src/router'
import { createAppStore, setAppStoreForTesting } from '../../src/stores/app'
import { MemoryStorage, fixedNow } from '../helpers'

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
})

describe('应用外壳冒烟', () => {
  it('挂载应用、导航、角色切换与直接路由无权限面板', async () => {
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

    expect(wrapper.text()).toContain('采购审核工作台')
    expect(wrapper.text()).toContain('采购需求')
    expect(wrapper.findAll('tbody tr')).toHaveLength(5)

    const skipLink = wrapper.find('.skip-link')
    await skipLink.trigger('click')
    expect(router.currentRoute.value.path).toBe('/requirements')
    expect(document.activeElement?.id).toBe('main-content')

    await router.push('/templates')
    await flushPromises()
    expect(wrapper.text()).toContain('评分模板配置')
    expect(wrapper.text()).toContain('内置默认模板')
    expect(wrapper.text()).toContain('价格 30%')

    const reviewerButton = wrapper
      .findAll('.role-switch__button')
      .find((button) => button.text() === '审核人')!
    await reviewerButton.trigger('click')
    await flushPromises()
    expect(store.state.role).toBe('reviewer')
    expect(wrapper.text()).toContain('审核人只读')

    await router.push('/requirements/new')
    await flushPromises()
    expect(wrapper.text()).toContain('无权限编辑采购需求')

    wrapper.unmount()
  })
})
