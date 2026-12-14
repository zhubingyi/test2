import type {
  RankedSupplier,
  RankingResult,
  Supplier,
  TemplateDimension,
  UnrankedSupplier,
} from '../types/models'
import { hasAllScores, supplierCompletion, supplierTotalRaw, totalText } from './scoring'

/**
 * 排名规则：按加权总分（整数 raw，等价于两位小数后的值）降序；
 * 同分并列，后续名次跳号（1、1、3）；同分按 zh-CN 名称升序稳定排序。
 */
export function rankSuppliers(
  suppliers: Supplier[],
  dimensions: TemplateDimension[],
): RankingResult {
  const completed = suppliers.filter((supplier) => hasAllScores(supplier, dimensions))
  const sorted = [...completed].sort((a, b) => {
    const totalA = supplierTotalRaw(a, dimensions) ?? 0
    const totalB = supplierTotalRaw(b, dimensions) ?? 0
    if (totalB !== totalA) return totalB - totalA
    return a.name.localeCompare(b.name, 'zh-CN')
  })

  const ranked: RankedSupplier[] = []
  let currentRank = 0
  for (let index = 0; index < sorted.length; index += 1) {
    const supplier = sorted[index]!
    const totalRaw = supplierTotalRaw(supplier, dimensions) ?? 0
    const previousRaw =
      index > 0 ? supplierTotalRaw(sorted[index - 1]!, dimensions) ?? 0 : null
    if (previousRaw === null || totalRaw !== previousRaw) currentRank = index + 1
    ranked.push({
      supplier,
      totalRaw,
      totalText: totalText(totalRaw),
      rank: currentRank,
    })
  }

  const unranked: UnrankedSupplier[] = suppliers
    .filter((supplier) => !hasAllScores(supplier, dimensions))
    .map((supplier) => {
      const completion = supplierCompletion(supplier, dimensions)
      return {
        supplier,
        missing: completion.missing,
        completion,
      }
    })

  return { ranked, unranked }
}
