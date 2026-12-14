import { describe, expect, it } from 'vitest'
import type { Supplier, TemplateDimension } from '../src/types/models'
import {
  dimensionWeightedText,
  getDimensionScore,
  hasAllScores,
  supplierCompletion,
  supplierTotalRaw,
  supplierTotalText,
  totalText,
} from '../src/domain/scoring'
import { createSeedData } from '../src/data/seed'

const dimensions: TemplateDimension[] = [
  { id: 'price', name: '价格', weight: 30 },
  { id: 'qualification', name: '资质', weight: 25 },
  { id: 'delivery', name: '交付能力', weight: 25 },
  { id: 'service', name: '服务', weight: 20 },
]

function supplier(scores: Record<string, number>): Supplier {
  return { id: 's1', name: '测试供应商', scores, comment: '' }
}

describe('加权总分', () => {
  it('AC-12：80/90/70/100 得到 84.00，各维度加权得分正确', () => {
    const target = supplier({ price: 80, qualification: 90, delivery: 70, service: 100 })
    expect(supplierTotalRaw(target, dimensions)).toBe(8400)
    expect(supplierTotalText(target, dimensions)).toBe('84.00')
    expect(dimensionWeightedText(80, 30)).toBe('24.00')
    expect(dimensionWeightedText(90, 25)).toBe('22.50')
    expect(dimensionWeightedText(70, 25)).toBe('17.50')
    expect(dimensionWeightedText(100, 20)).toBe('20.00')
  })

  it('0 分是合法分数，按 0 计入而非未评分', () => {
    const target = supplier({ price: 0, qualification: 0, delivery: 0, service: 0 })
    expect(getDimensionScore(target, 'price')).toBe(0)
    expect(hasAllScores(target, dimensions)).toBe(true)
    expect(supplierTotalText(target, dimensions)).toBe('0.00')
  })

  it('缺少任一维度时总分为 null / “—”', () => {
    const target = supplier({ price: 80, qualification: 90, delivery: 70 })
    expect(supplierTotalRaw(target, dimensions)).toBeNull()
    expect(supplierTotalText(target, dimensions)).toBe('—')
  })

  it('非法分数视为未评分，不参与计算', () => {
    const target = supplier({ price: 80.5, qualification: 90, delivery: 70, service: 100 })
    expect(supplierTotalRaw(target, dimensions)).toBeNull()
    expect(supplierCompletion(target, dimensions).missing.map((item) => item.id)).toEqual(['price'])
  })

  it('使用整数运算避免浮点误差', () => {
    const target = supplier({ price: 87, qualification: 93, delivery: 91, service: 89 })
    expect(supplierTotalRaw(target, dimensions)).toBe(8990)
    expect(totalText(8990)).toBe('89.90')
  })

  it('演示数据中已完成需求的总分与需求基准一致', () => {
    const data = createSeedData()
    const requirement = data.requirements.find((item) => item.code === 'PR-20261201-001')!
    const expected = [
      ['华信科技', '88.40'],
      ['智汇办公', '87.65'],
      ['联创数码', '86.05'],
    ]
    for (const [name, total] of expected) {
      const target = requirement.suppliers.find((item) => item.name === name)!
      expect(supplierTotalText(target, requirement.templateSnapshot!.dimensions)).toBe(total)
    }
  })
})
