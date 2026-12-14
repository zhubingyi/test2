import { describe, expect, it } from 'vitest'
import { createAppStore } from '../src/stores/app'
import { MemoryStorage, fixedNow } from './helpers'
import { templateFormFrom, validRequirementForm } from './storeHelpers'

function setup() {
  const storage = new MemoryStorage()
  const store = createAppStore(storage, fixedNow())
  return { storage, store }
}

describe('应用 store：需求与编号', () => {
  it('创建草稿生成当天递增编号并持久化', () => {
    const { storage, store } = setup()
    const first = store.createRequirement(validRequirementForm())
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.value.code).toBe('PR-20261214-002')
    expect(first.value.status).toBe('draft')
    expect(first.value.suppliers).toHaveLength(2)
    expect(first.value.suppliers[0]!.quoteAmount).toBe(100000)

    const second = store.createRequirement(validRequirementForm({ name: '第二条测试需求' }))
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.value.code).toBe('PR-20261214-003')

    // 重新从 storage 加载，确认持久化。
    const reloaded = createAppStore(storage, fixedNow())
    expect(reloaded.state.data.requirements[0]!.code).toBe('PR-20261214-003')
  })

  it('删除草稿后编号不复用', () => {
    const { store } = setup()
    const created = store.createRequirement(validRequirementForm())
    if (!created.ok) throw new Error('创建失败')
    expect(store.deleteRequirement(created.value.id).ok).toBe(true)
    const next = store.createRequirement(validRequirementForm({ name: '删除后新建需求' }))
    if (!next.ok) throw new Error('创建失败')
    expect(next.value.code).toBe('PR-20261214-003')
  })

  it('表单校验失败不写库', () => {
    const { store } = setup()
    const before = store.state.data.requirements.length
    const result = store.createRequirement(validRequirementForm({ name: 'A', budget: '0' }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.fieldErrors?.name).toBeTruthy()
    expect(store.state.data.requirements.length).toBe(before)
  })

  it('非草稿不可编辑/删除，审核人不可新建', () => {
    const { store } = setup()
    const completed = store.state.data.requirements.find((item) => item.status === 'completed')!
    expect(store.updateRequirement(completed.id, validRequirementForm()).ok).toBe(false)
    expect(store.deleteRequirement(completed.id).ok).toBe(false)
    store.setRole('reviewer')
    const result = store.createRequirement(validRequirementForm())
    expect(result.ok).toBe(false)
    expect(store.state.data.requirements.length).toBe(5)
  })

  it('更新草稿保留供应商数据并持久化', () => {
    const { store } = setup()
    const draft = store.state.data.requirements.find((item) => item.status === 'draft')!
    const result = store.updateRequirement(draft.id, {
      name: '实验室耗材框架采购（更新）',
      department: draft.department,
      owner: draft.owner,
      category: draft.category,
      budget: draft.budget.toFixed(2),
      method: draft.method,
      expectedDeliveryDate: '2027-05-01',
      description: draft.description,
      templateId: draft.templateId!,
      suppliers: draft.suppliers.map((supplier) => ({
        id: supplier.id,
        persisted: true,
        name: supplier.name,
        quoteAmount: supplier.quoteAmount?.toFixed(2) ?? '',
        contact: supplier.contact ?? '',
        remark: supplier.remark ?? '',
      })),
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.name).toContain('更新')
    expect(result.value.suppliers[0]!.id).toBe(draft.suppliers[0]!.id)
  })

  it('写入失败时不提交内存状态并返回失败', () => {
    const { storage, store } = setup()
    const before = store.state.data.requirements.length
    storage.failWrites = true
    const result = store.createRequirement(validRequirementForm())
    expect(result.ok).toBe(false)
    expect(store.state.data.requirements.length).toBe(before)
    expect(store.state.persistWarning).toContain('失败')
  })

  it('角色写入本地存储并保留', () => {
    const { storage, store } = setup()
    store.setRole('reviewer')
    expect(store.state.role).toBe('reviewer')
    const reloaded = createAppStore(storage, fixedNow())
    expect(reloaded.state.role).toBe('reviewer')
  })

  it('重置演示数据保留角色并恢复种子', () => {
    const { store } = setup()
    const created = store.createRequirement(validRequirementForm())
    expect(created.ok).toBe(true)
    store.setRole('reviewer')
    const reset = store.resetDemoData()
    expect(reset.persisted).toBe(true)
    expect(store.state.role).toBe('reviewer')
    expect(store.state.data.requirements).toHaveLength(5)
  })
})

describe('应用 store：模板版本化', () => {
  it('AC-08：默认模板四维权重 30/25/25/20，合计 100', () => {
    const { store } = setup()
    const template = store.findTemplate('TPL-DEFAULT')!
    const version = store.currentTemplateVersion(template)!
    expect(version.dimensions.map((dimension) => [dimension.name, dimension.weight])).toEqual([
      ['价格', 30],
      ['资质', 25],
      ['交付能力', 25],
      ['服务', 20],
    ])
    expect(version.dimensions.reduce((sum, dimension) => sum + dimension.weight, 0)).toBe(100)
    expect(template.isDefault).toBe(true)
  })

  it('编辑模板生成新版本，旧版本保留', () => {
    const { store } = setup()
    const values = templateFormFrom(store, 'TPL-DEFAULT')
    values.name = '内置默认模板'
    values.dimensions[0]!.weight = '20'
    values.dimensions.push({
      id: 'dim-new-tech',
      name: '技术方案',
      weight: '10',
      description: '技术方案完整性',
    })
    const result = store.updateTemplate('TPL-DEFAULT', values)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.changed).toBe(true)
    expect(result.value.template.currentVersion).toBe(2)
    expect(result.value.template.versions).toHaveLength(2)
    const v1 = result.value.template.versions.find((version) => version.version === 1)!
    expect(v1.dimensions[0]!.weight).toBe(30)
    expect(v1.dimensions).toHaveLength(4)
    const v2 = result.value.template.versions.find((version) => version.version === 2)!
    expect(v2.dimensions[0]!.weight).toBe(20)
    expect(v2.dimensions).toHaveLength(5)
  })

  it('无变化时不生成新版本', () => {
    const { store } = setup()
    const values = templateFormFrom(store, 'TPL-DEFAULT')
    const result = store.updateTemplate('TPL-DEFAULT', values)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.changed).toBe(false)
    expect(result.value.template.currentVersion).toBe(1)
  })

  it('AC-11：开始评分固化快照，后续模板修改不回算', () => {
    const { store } = setup()
    const draft = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261212-001',
    )!
    const started = store.startScoring(draft.id)
    expect(started.ok).toBe(true)
    if (!started.ok) return
    expect(started.value.status).toBe('scoring')
    expect(started.value.templateSnapshot?.version).toBe(1)
    const snapshotBefore = JSON.stringify(started.value.templateSnapshot)

    const values = templateFormFrom(store, 'TPL-DEFAULT')
    values.dimensions[0]!.weight = '20'
    values.dimensions.push({
      id: 'dim-new-tech',
      name: '技术方案',
      weight: '10',
      description: '',
    })
    expect(store.updateTemplate('TPL-DEFAULT', values).ok).toBe(true)

    const after = store.findRequirement(draft.id)!
    expect(JSON.stringify(after.templateSnapshot)).toBe(snapshotBefore)
    expect(after.templateSnapshot!.dimensions[0]!.weight).toBe(30)
  })

  it('草稿无供应商或已选模板不存在时不能开始评分', () => {
    const { store } = setup()
    const emptyDraft = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261214-001',
    )!
    const result = store.startScoring(emptyDraft.id)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('至少添加一家')
  })

  it('审核人不能编辑模板', () => {
    const { store } = setup()
    store.setRole('reviewer')
    const values = templateFormFrom(store, 'TPL-DEFAULT')
    values.name = '审核人改名'
    const result = store.updateTemplate('TPL-DEFAULT', values)
    expect(result.ok).toBe(false)
  })

  it('默认模板不可删除，被引用模板不可删除，未引用模板可删除', () => {
    const { store } = setup()
    expect(store.deleteTemplate('TPL-DEFAULT').ok).toBe(false)
    expect(store.deleteTemplate('TPL-SERVICE').ok).toBe(false)
    expect(store.templateReferenceCount('TPL-SERVICE')).toBeGreaterThan(0)

    const created = store.createTemplate({
      name: '未引用模板',
      dimensions: [
        { id: 'd1', name: '价格', weight: '60', description: '' },
        { id: 'd2', name: '服务', weight: '40', description: '' },
      ],
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(store.deleteTemplate(created.value.id).ok).toBe(true)
  })

  it('重置默认模板恢复 30/25/25/20 并生成新版本', () => {
    const { store } = setup()
    const values = templateFormFrom(store, 'TPL-DEFAULT')
    values.dimensions[0]!.weight = '20'
    values.dimensions.push({
      id: 'dim-new-tech',
      name: '技术方案',
      weight: '10',
      description: '',
    })
    expect(store.updateTemplate('TPL-DEFAULT', values).ok).toBe(true)
    const result = store.resetDefaultTemplate('TPL-DEFAULT')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.template.currentVersion).toBe(3)
    const current = store.currentTemplateVersion(result.value.template)!
    expect(current.dimensions.map((dimension) => dimension.weight)).toEqual([30, 25, 25, 20])
    expect(current.name).toBe('内置默认模板')
  })

  it('复制模板保留维度权重并自动避免重名', () => {
    const { store } = setup()
    const first = store.duplicateTemplate('TPL-SERVICE')
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(store.currentTemplateVersion(first.value)!.name).toBe('服务类采购模板 副本')
    expect(store.currentTemplateVersion(first.value)!.dimensions).toEqual(
      store.currentTemplateVersion(store.findTemplate('TPL-SERVICE')!)!.dimensions,
    )
    const second = store.duplicateTemplate('TPL-SERVICE')
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(store.currentTemplateVersion(second.value)!.name).toBe('服务类采购模板 副本 2')
  })

  it('模板名称重复被拒绝', () => {
    const { store } = setup()
    const result = store.createTemplate({
      name: '内置默认模板',
      dimensions: [
        { id: 'd1', name: '价格', weight: '60', description: '' },
        { id: 'd2', name: '服务', weight: '40', description: '' },
      ],
    })
    expect(result.ok).toBe(false)
  })
})
