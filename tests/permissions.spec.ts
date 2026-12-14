import { describe, expect, it } from 'vitest'
import type { Requirement, Role } from '../src/types/models'
import {
  actionDisabledReason,
  can,
  resolveRequirementAccess,
} from '../src/domain/permissions'
import { createSeedData } from '../src/data/seed'

const data = createSeedData()
const completed = data.requirements.find((item) => item.status === 'completed')!
const pending = data.requirements.find((item) => item.status === 'pending_review')!
const scoring = data.requirements.find((item) => item.status === 'scoring')!
const draft = data.requirements.find((item) => item.status === 'draft')!
const emptyDraft = data.requirements.find(
  (item) => item.status === 'draft' && item.suppliers.length === 0,
)!

function clone(requirement: Requirement): Requirement {
  return JSON.parse(JSON.stringify(requirement)) as Requirement
}

describe('角色与状态动作矩阵', () => {
  it('采购专员可新建需求，审核人不可', () => {
    expect(can('createRequirement', 'buyer')).toBe(true)
    expect(can('createRequirement', 'reviewer')).toBe(false)
    expect(actionDisabledReason('createRequirement', 'reviewer')).toContain('审核人')
  })

  it('仅草稿可编辑/删除/开始评分', () => {
    for (const role of ['buyer'] as Role[]) {
      expect(can('editRequirement', role, draft)).toBe(true)
      expect(can('editRequirement', role, scoring)).toBe(false)
      expect(can('deleteRequirement', role, draft)).toBe(true)
      expect(can('deleteRequirement', role, completed)).toBe(false)
      expect(can('startScoring', role, draft)).toBe(true)
      expect(can('startScoring', role, scoring)).toBe(false)
    }
    expect(can('editRequirement', 'reviewer', draft)).toBe(false)
  })

  it('评分中可保存与提交，待复核由审核人复核', () => {
    expect(can('saveScores', 'buyer', scoring)).toBe(true)
    expect(can('saveScores', 'reviewer', scoring)).toBe(false)
    expect(can('submitReview', 'buyer', scoring)).toBe(true)
    expect(can('submitReview', 'reviewer', scoring)).toBe(false)
    expect(can('reviewScores', 'reviewer', pending)).toBe(true)
    expect(can('reviewScores', 'buyer', pending)).toBe(false)
    expect(can('returnForChanges', 'reviewer', pending)).toBe(true)
    expect(can('completeReview', 'reviewer', pending)).toBe(true)
    expect(can('completeReview', 'buyer', pending)).toBe(false)
  })

  it('已完成不可再修改或退回', () => {
    expect(can('completeReview', 'reviewer', completed)).toBe(false)
    expect(can('returnForChanges', 'reviewer', completed)).toBe(false)
    expect(can('saveScores', 'buyer', completed)).toBe(false)
    expect(can('exportExcel', 'buyer', completed)).toBe(true)
    expect(can('exportExcel', 'reviewer', completed)).toBe(true)
    expect(can('exportExcel', 'buyer', pending)).toBe(false)
  })

  it('导出禁用原因为完成复核后才能导出', () => {
    expect(actionDisabledReason('exportExcel', 'buyer', pending)).toBe(
      '完成复核后才能导出 Excel',
    )
  })

  it('开始评分前置条件给出具体原因', () => {
    expect(actionDisabledReason('startScoring', 'buyer', emptyDraft)).toContain('至少添加一家')
    const noTemplate = clone(draft)
    noTemplate.templateId = undefined
    expect(actionDisabledReason('startScoring', 'buyer', noTemplate)).toContain('模板')
  })

  it('提交复核前置条件能指出具体供应商与缺失维度', () => {
    const reason = actionDisabledReason('submitReview', 'buyer', scoring)
    expect(reason).toContain('青禾生态')
    expect(reason).toContain('服务响应')
  })

  it('模板编辑权限仅采购专员', () => {
    expect(can('editTemplates', 'buyer')).toBe(true)
    expect(can('editTemplates', 'reviewer')).toBe(false)
    expect(actionDisabledReason('editTemplates', 'reviewer')).toContain('审核人')
  })
})

describe('直接路由访问判定', () => {
  it('新建需求仅采购专员', () => {
    expect(resolveRequirementAccess('new', 'buyer').kind).toBe('allow')
    expect(resolveRequirementAccess('new', 'reviewer').kind).toBe('deny')
  })

  it('编辑需求审核人被拒绝', () => {
    const access = resolveRequirementAccess('edit', 'reviewer', draft)
    expect(access.kind).toBe('deny')
  })

  it('未知需求返回 missing', () => {
    expect(resolveRequirementAccess('detail', 'buyer', undefined).kind).toBe('missing')
    expect(resolveRequirementAccess('score', 'buyer', undefined).kind).toBe('missing')
    expect(resolveRequirementAccess('result', 'reviewer', undefined).kind).toBe('missing')
  })

  it('草稿评分重定向详情，草稿结果重定向编辑', () => {
    const score = resolveRequirementAccess('score', 'buyer', draft)
    expect(score).toEqual({ kind: 'redirect', to: `/requirements/${draft.id}` })
    const result = resolveRequirementAccess('result', 'buyer', draft)
    expect(result).toEqual({ kind: 'redirect', to: `/requirements/${draft.id}/edit` })
  })

  it('非草稿评分与结果允许两种角色访问（页面内再判定只读）', () => {
    expect(resolveRequirementAccess('score', 'buyer', scoring).kind).toBe('allow')
    expect(resolveRequirementAccess('score', 'reviewer', pending).kind).toBe('allow')
    expect(resolveRequirementAccess('result', 'buyer', completed).kind).toBe('allow')
  })
})
