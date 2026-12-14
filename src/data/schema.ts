import type {
  AppData,
  Requirement,
  RequirementStatus,
  Supplier,
  Template,
} from '../types/models'

const STATUSES: RequirementStatus[] = ['draft', 'scoring', 'pending_review', 'completed']

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isValidSupplier(value: unknown): value is Supplier {
  if (!isObject(value)) return false
  if (!isString(value.id) || !isString(value.name)) return false
  if (value.name.trim() === '') return false
  if (!isObject(value.scores) || !isString(value.comment)) return false
  if (value.quoteAmount !== undefined && typeof value.quoteAmount !== 'number') return false
  return true
}

function isValidRequirement(value: unknown): value is Requirement {
  if (!isObject(value)) return false
  if (!isString(value.id) || !isString(value.code) || !isString(value.name)) return false
  if (!isString(value.status) || !STATUSES.includes(value.status as RequirementStatus)) {
    return false
  }
  if (typeof value.budget !== 'number' || !Number.isFinite(value.budget)) return false
  if (!isString(value.method) || !isString(value.expectedDeliveryDate)) return false
  if (!isString(value.department) || !isString(value.owner) || !isString(value.description)) {
    return false
  }
  if (!isString(value.createdAt) || !isString(value.updatedAt)) return false
  if (!Array.isArray(value.suppliers) || !value.suppliers.every(isValidSupplier)) return false
  if (value.templateSnapshot !== undefined) {
    const snapshot = value.templateSnapshot
    if (!isObject(snapshot) || !Array.isArray(snapshot.dimensions)) return false
    if (!snapshot.dimensions.every((item) => isObject(item) && isString(item.id) && isString(item.name))) {
      return false
    }
  }
  return true
}

function isValidTemplate(value: unknown): value is Template {
  if (!isObject(value)) return false
  if (!isString(value.id) || typeof value.isDefault !== 'boolean') return false
  if (typeof value.currentVersion !== 'number') return false
  if (!Array.isArray(value.versions) || value.versions.length === 0) return false
  const versionsValid = value.versions.every((version) => {
    if (!isObject(version)) return false
    if (typeof version.version !== 'number' || !isString(version.name)) return false
    if (!Array.isArray(version.dimensions)) return false
    return version.dimensions.every((dimension) => {
      return (
        isObject(dimension) &&
        isString(dimension.id) &&
        isString(dimension.name) &&
        typeof dimension.weight === 'number'
      )
    })
  })
  if (!versionsValid) return false
  const current = value.versions.some(
    (version) => isObject(version) && version.version === value.currentVersion,
  )
  return current
}

/** 只做“能安全渲染”的最小运行时校验；失败按损坏处理并恢复种子。 */
export function validateAppData(value: unknown): value is AppData {
  if (!isObject(value)) return false
  if (value.schemaVersion !== 1) return false
  if (!Array.isArray(value.templates) || !value.templates.every(isValidTemplate)) return false
  if (
    !Array.isArray(value.requirements) ||
    !value.requirements.every(isValidRequirement)
  ) {
    return false
  }
  if (!isObject(value.counters)) return false
  if (!isString(value.seededAt) || !isString(value.lastUpdatedAt)) return false
  return true
}
