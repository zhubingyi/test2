import { describe, expect, it } from 'vitest'
import { commitRequirementCounter, localDateKey, nextRequirementCode } from '../src/domain/codes'
import { createSeedData } from '../src/data/seed'

describe('需求编号', () => {
  it('2026-12-14 的下一个编号为 PR-20261214-002', () => {
    const data = createSeedData()
    const next = nextRequirementCode(data, new Date(2026, 11, 14))
    expect(next).toEqual({ code: 'PR-20261214-002', counter: 2 })
  })

  it('同一天递增，跨日从 001 重新开始', () => {
    const data = createSeedData()
    const first = nextRequirementCode(data, new Date(2026, 11, 15))
    expect(first.code).toBe('PR-20261215-001')
    commitRequirementCounter(data, new Date(2026, 11, 15), first.counter)
    const second = nextRequirementCode(data, new Date(2026, 11, 15))
    expect(second.code).toBe('PR-20261215-002')
    const otherDay = nextRequirementCode(data, new Date(2026, 11, 16))
    expect(otherDay.code).toBe('PR-20261216-001')
  })

  it('删除记录后编号不复用（计数器只增不减）', () => {
    const data = createSeedData()
    const date = new Date(2026, 11, 14)
    const next = nextRequirementCode(data, date)
    commitRequirementCounter(data, date, next.counter)
    // 模拟删除记录，但计数器保留。
    const afterDelete = nextRequirementCode(data, date)
    expect(afterDelete.code).toBe('PR-20261214-003')
  })

  it('使用本地时区的 YYYYMMDD', () => {
    expect(localDateKey(new Date(2026, 0, 2))).toBe('20260102')
  })
})
