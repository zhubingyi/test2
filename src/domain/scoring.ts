import type {
  Completion,
  Requirement,
  Supplier,
  TemplateDimension,
} from '../types/models'

export function isValidScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
}

/** 读取某维度得分；缺失（含 0 分）判断使用 hasOwnProperty，避免把 0 当成未评分。 */
export function getDimensionScore(
  supplier: Supplier,
  dimensionId: string,
): number | undefined {
  if (!Object.prototype.hasOwnProperty.call(supplier.scores, dimensionId)) return undefined
  const value = supplier.scores[dimensionId]
  return isValidScore(value) ? value : undefined
}

export function dimensionWeightedRaw(score: number, weight: number): number {
  return score * weight
}

export function dimensionWeightedText(score: number, weight: number): string {
  return (dimensionWeightedRaw(score, weight) / 100).toFixed(2)
}

/**
 * 加权总分 × 100（整数）。缺失或非法维度返回 null。
 * 使用整数求和，避免 0.1 + 0.2 类浮点误差。
 */
export function supplierTotalRaw(
  supplier: Supplier,
  dimensions: TemplateDimension[],
): number | null {
  let sum = 0
  for (const dimension of dimensions) {
    const score = getDimensionScore(supplier, dimension.id)
    if (score === undefined) return null
    sum += dimensionWeightedRaw(score, dimension.weight)
  }
  return sum
}

export function supplierTotalText(
  supplier: Supplier,
  dimensions: TemplateDimension[],
): string {
  const raw = supplierTotalRaw(supplier, dimensions)
  return raw === null ? '—' : totalText(raw)
}

export function totalText(raw: number): string {
  return (raw / 100).toFixed(2)
}

export function supplierCompletion(
  supplier: Supplier,
  dimensions: TemplateDimension[],
): Completion {
  const missing = dimensions.filter(
    (dimension) => getDimensionScore(supplier, dimension.id) === undefined,
  )
  return {
    filled: dimensions.length - missing.length,
    total: dimensions.length,
    missing,
    complete: missing.length === 0,
  }
}

export function hasAllScores(
  supplier: Supplier,
  dimensions: TemplateDimension[],
): boolean {
  return dimensions.every(
    (dimension) => getDimensionScore(supplier, dimension.id) !== undefined,
  )
}

export function completedSupplierCount(
  requirement: Requirement,
  dimensions: TemplateDimension[],
): number {
  return requirement.suppliers.filter((supplier) => hasAllScores(supplier, dimensions)).length
}

export function requirementDimensions(requirement: Requirement): TemplateDimension[] {
  return requirement.templateSnapshot?.dimensions ?? []
}
