import { describe, expect, it } from 'vitest'
import { createAppStore } from '../src/stores/app'
import { exportBlockedReason } from '../src/export/workbook'
import { MemoryStorage, fixedNow } from './helpers'
import { draftsFrom, totalFor } from './storeHelpers'

function setup() {
  const store = createAppStore(new MemoryStorage(), fixedNow())
  return store
}

describe('评分、提交与复核流程', () => {
  it('AC-15：评分未完成时不能提交，补齐后可提交并转待复核', () => {
    const store = setup()
    const requirement = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261210-001',
    )!
    expect(requirement.status).toBe('scoring')
    expect(store.submitReview(requirement.id).ok).toBe(false)

    const drafts = draftsFrom(requirement)
    const incomplete = drafts.find((draft) => draft.supplierId === 'sup-qinghe')!
    expect(incomplete.scores['dim-response']).toBe('')
    incomplete.scores['dim-response'] = '88'
    const saved = store.saveScores(requirement.id, drafts)
    expect(saved.ok).toBe(true)

    const submitted = store.submitReview(requirement.id)
    expect(submitted.ok).toBe(true)
    if (!submitted.ok) return
    expect(submitted.value.status).toBe('pending_review')
    expect(submitted.value.submittedAt).toBeTruthy()
    expect(totalFor(submitted.value, 'sup-qinghe')).toBe('84.50')
  })

  it('AC-16：审核人可复核调整评分并确认完成，记录复核信息', () => {
    const store = setup()
    const requirement = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261205-001',
    )!
    store.setRole('reviewer')
    const drafts = draftsFrom(requirement)
    const first = drafts[0]!
    first.scores['dim-price-svc'] = '80'
    first.comment = '复核后调整了价格得分。'
    const saved = store.saveScores(requirement.id, drafts)
    expect(saved.ok).toBe(true)
    const afterSave = store.findRequirement(requirement.id)!
    expect(afterSave.status).toBe('pending_review')
    expect(afterSave.suppliers[0]!.scoreUpdatedBy).toBe('reviewer')
    expect(totalFor(afterSave, 'sup-yunqi')).toBe('86.40')

    const completed = store.completeReview(requirement.id, '同意确认评审结果。')
    expect(completed.ok).toBe(true)
    if (!completed.ok) return
    expect(completed.value.status).toBe('completed')
    expect(completed.value.reviewedBy).toBe('reviewer')
    expect(completed.value.reviewedAt).toBeTruthy()
    expect(completed.value.reviewComment).toBe('同意确认评审结果。')
    expect(exportBlockedReason(completed.value)).toBeNull()
    expect(store.saveScores(requirement.id, drafts).ok).toBe(false)
    expect(store.returnForChanges(requirement.id, '再改一下').ok).toBe(false)
  })

  it('退回修改必须填写复核意见，退回后采购专员可修改并重新提交', () => {
    const store = setup()
    const requirement = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261205-001',
    )!
    store.setRole('reviewer')
    expect(store.returnForChanges(requirement.id, '').ok).toBe(false)
    const returned = store.returnForChanges(requirement.id, '请补充云服务容灾说明并复核价格。')
    expect(returned.ok).toBe(true)
    if (!returned.ok) return
    expect(returned.value.status).toBe('scoring')
    expect(returned.value.lastReturnReason).toContain('容灾')
    expect(returned.value.lastReturnedAt).toBeTruthy()

    store.setRole('buyer')
    const drafts = draftsFrom(returned.value)
    drafts[0]!.comment = '已补充容灾说明。'
    expect(store.saveScores(requirement.id, drafts).ok).toBe(true)
    expect(store.submitReview(requirement.id).ok).toBe(true)

    store.setRole('reviewer')
    const completed = store.completeReview(requirement.id, '已复核，同意。')
    expect(completed.ok).toBe(true)
  })

  it('采购专员不能执行退回/确认完成，审核人不能提交复核', () => {
    const store = setup()
    const pending = store.state.data.requirements.find(
      (item) => item.status === 'pending_review',
    )!
    expect(store.returnForChanges(pending.id, '意见').ok).toBe(false)
    expect(store.completeReview(pending.id, '').ok).toBe(false)

    const scoring = store.state.data.requirements.find((item) => item.status === 'scoring')!
    store.setRole('reviewer')
    expect(store.submitReview(scoring.id).ok).toBe(false)
    expect(store.saveScores(scoring.id, draftsFrom(scoring)).ok).toBe(false)
  })

  it('提交复核会清空上一轮复核字段，但保留退回原因', () => {
    const store = setup()
    const pending = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261205-001',
    )!
    store.setRole('reviewer')
    store.returnForChanges(pending.id, '请补充材料')
    store.setRole('buyer')
    const scoring = store.findRequirement(pending.id)!
    const drafts = draftsFrom(scoring)
    expect(store.saveScores(pending.id, drafts).ok).toBe(true)
    const submitted = store.submitReview(pending.id)
    expect(submitted.ok).toBe(true)
    if (!submitted.ok) return
    expect(submitted.value.reviewComment).toBeUndefined()
    expect(submitted.value.reviewedBy).toBeUndefined()
    expect(submitted.value.lastReturnReason).toBe('请补充材料')
  })

  it('提交复核要求每家评语非空', () => {
    const store = setup()
    const requirement = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261210-001',
    )!
    const drafts = draftsFrom(requirement)
    for (const draft of drafts) {
      for (const dimension of requirement.templateSnapshot!.dimensions) {
        if (draft.scores[dimension.id] === '') draft.scores[dimension.id] = '80'
      }
    }
    drafts[0]!.comment = '   '
    expect(store.saveScores(requirement.id, drafts).ok).toBe(true)
    const result = store.submitReview(requirement.id)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('评语为空')
  })

  it('复核人保存复核评分时要求完整且评语非空', () => {
    const store = setup()
    const pending = store.state.data.requirements.find(
      (item) => item.code === 'PR-20261205-001',
    )!
    store.setRole('reviewer')
    const drafts = draftsFrom(pending)
    drafts[0]!.scores['dim-tech'] = ''
    const result = store.saveScores(pending.id, drafts)
    expect(result.ok).toBe(false)
  })

  it('越状态直接调用被拒绝且不修改数据', () => {
    const store = setup()
    const completed = store.state.data.requirements.find((item) => item.status === 'completed')!
    const before = JSON.stringify(completed)
    expect(store.startScoring(completed.id).ok).toBe(false)
    expect(store.submitReview(completed.id).ok).toBe(false)
    expect(store.deleteRequirement(completed.id).ok).toBe(false)
    expect(JSON.stringify(store.findRequirement(completed.id))).toBe(before)
  })
})
