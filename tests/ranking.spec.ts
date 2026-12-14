import { describe, expect, it } from 'vitest'
import type { Supplier, TemplateDimension } from '../src/types/models'
import { rankSuppliers } from '../src/domain/ranking'
import { createSeedData } from '../src/data/seed'
import { supplierTotalText } from '../src/domain/scoring'

const dimensions: TemplateDimension[] = [
  { id: 'price', name: '价格', weight: 50 },
  { id: 'service', name: '服务', weight: 50 },
]

function supplier(id: string, name: string, score: number): Supplier {
  return { id, name, scores: { price: score, service: score }, comment: '' }
}

describe('排名', () => {
  it('AC-18：演示三家供应商 88.40/87.65/86.05 排名 1/2/3', () => {
    const requirement = createSeedData().requirements.find(
      (item) => item.code === 'PR-20261201-001',
    )!
    const dims = requirement.templateSnapshot!.dimensions
    const { ranked, unranked } = rankSuppliers(requirement.suppliers, dims)
    expect(ranked.map((entry) => entry.supplier.name)).toEqual([
      '华信科技',
      '智汇办公',
      '联创数码',
    ])
    expect(ranked.map((entry) => entry.totalText)).toEqual(['88.40', '87.65', '86.05'])
    expect(ranked.map((entry) => entry.rank)).toEqual([1, 2, 3])
    expect(unranked).toHaveLength(0)
  })

  it('同分并列，后续名次跳号（1、1、3）', () => {
    const result = rankSuppliers(
      [supplier('a', 'A 公司', 80), supplier('b', 'B 公司', 80), supplier('c', 'C 公司', 70)],
      dimensions,
    )
    expect(result.ranked.map((entry) => entry.rank)).toEqual([1, 1, 3])
    expect(result.ranked.map((entry) => entry.totalText)).toEqual(['80.00', '80.00', '70.00'])
  })

  it('同分按 zh-CN 名称升序稳定排序', () => {
    const result = rankSuppliers(
      [supplier('b', 'B 公司', 90), supplier('a', 'A 公司', 90)],
      dimensions,
    )
    expect(result.ranked.map((entry) => entry.supplier.name)).toEqual(['A 公司', 'B 公司'])
  })

  it('未完成评分的供应商不参与排名，并返回缺失维度', () => {
    const incomplete: Supplier = {
      id: 'x',
      name: '未完成公司',
      scores: { price: 90 },
      comment: '',
    }
    const result = rankSuppliers([incomplete, supplier('a', 'A 公司', 80)], dimensions)
    expect(result.ranked.map((entry) => entry.supplier.id)).toEqual(['a'])
    expect(result.unranked).toHaveLength(1)
    expect(result.unranked[0]!.missing.map((item) => item.id)).toEqual(['service'])
    expect(result.unranked[0]!.completion.filled).toBe(1)
  })

  it('空列表返回空排名', () => {
    expect(rankSuppliers([], dimensions)).toEqual({ ranked: [], unranked: [] })
  })

  it('排名总分与展示的总分一致', () => {
    const result = rankSuppliers([supplier('a', 'A 公司', 73)], dimensions)
    expect(result.ranked[0]!.totalText).toBe(
      supplierTotalText(result.ranked[0]!.supplier, dimensions),
    )
  })
})
