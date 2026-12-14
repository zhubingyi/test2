import type {
  FieldErrors,
  RequirementFormValues,
  SupplierFormRow,
  TemplateDimension,
  TemplateDimensionFormRow,
  TemplateFormValues,
} from '../types/models'
import { charLength } from './format'

export const MAX_SUPPLIERS = 20
export const MIN_DIMENSIONS = 2
export const MAX_DIMENSIONS = 10

/** 校验 YYYY-MM-DD 是否为真实日历日期（含闰年）。 */
export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [yearText, monthText, dayText] = value.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function validateBudgetInput(value: string): string | null {
  const text = value.trim()
  if (!text) return '请输入预算金额'
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) {
    return '预算金额需大于 0，最多 2 位小数'
  }
  const amount = Number(text)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999_999_999.99) {
    return '预算金额需大于 0，最多 2 位小数'
  }
  return null
}

export function validateQuoteInput(value: string): string | null {
  const text = value.trim()
  if (!text) return null
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) {
    return '报价需为不小于 0 的数字，最多 2 位小数'
  }
  const amount = Number(text)
  if (!Number.isFinite(amount) || amount < 0 || amount > 999_999_999.99) {
    return '报价需为不小于 0 的数字，最多 2 位小数'
  }
  return null
}

const normalized = (value: string) => value.trim().toLocaleLowerCase('zh-CN')

export function validateSupplierRows(
  rows: SupplierFormRow[],
  options: { requireAtLeastOne: boolean },
): FieldErrors {
  const errors: FieldErrors = {}
  if (rows.length > MAX_SUPPLIERS) {
    errors.suppliers = `最多添加 ${MAX_SUPPLIERS} 家供应商/投标方案`
  }
  if (options.requireAtLeastOne && rows.length === 0) {
    errors.suppliers = '请至少添加一家供应商/投标方案'
  }

  const seen = new Map<string, string>()
  for (const row of rows) {
    const name = row.name.trim()
    const key = `supplier.${row.id}`
    if (charLength(name) < 2 || charLength(name) > 50) {
      errors[`${key}.name`] = '请输入 2–50 字的供应商/投标方案名称'
    } else {
      const nameKey = normalized(name)
      if (seen.has(nameKey)) {
        errors[`${key}.name`] = '供应商/投标方案名称不能重复'
      } else {
        seen.set(nameKey, row.id)
      }
    }

    const quoteError = validateQuoteInput(row.quoteAmount)
    if (quoteError) errors[`${key}.quoteAmount`] = quoteError
    if (charLength(row.contact.trim()) > 30) {
      errors[`${key}.contact`] = '联系人不能超过 30 字'
    }
    if (charLength(row.remark.trim()) > 200) {
      errors[`${key}.remark`] = '备注不能超过 200 字'
    }
  }
  return errors
}

export function validateRequirementValues(
  values: RequirementFormValues,
  options: {
    today: string
    templateIds: string[]
    requireAtLeastOneSupplier?: boolean
  },
): FieldErrors {
  const errors: FieldErrors = {}

  const name = values.name.trim()
  if (charLength(name) < 2 || charLength(name) > 50) {
    errors.name = '请输入 2–50 字的需求名称'
  }
  const department = values.department.trim()
  if (charLength(department) < 2 || charLength(department) > 30) {
    errors.department = '请输入采购部门（2–30 字）'
  }
  const owner = values.owner.trim()
  if (charLength(owner) < 2 || charLength(owner) > 20) {
    errors.owner = '请输入负责人（2–20 字）'
  }
  if (!values.category) {
    errors.category = '请选择采购类别'
  }
  const budgetError = validateBudgetInput(values.budget)
  if (budgetError) errors.budget = budgetError
  if (!values.method) {
    errors.method = '请选择采购方式'
  }
  if (!values.expectedDeliveryDate) {
    errors.expectedDeliveryDate = '请选择期望交付日期'
  } else if (!isValidDateString(values.expectedDeliveryDate)) {
    errors.expectedDeliveryDate = '请输入合法的日期（YYYY-MM-DD）'
  } else if (values.expectedDeliveryDate < options.today) {
    errors.expectedDeliveryDate = '期望交付日期不能早于今天'
  }
  const description = values.description.trim()
  if (charLength(description) < 10 || charLength(description) > 1000) {
    errors.description = '需求描述需为 10–1000 字'
  }
  if (!values.templateId) {
    errors.templateId = '请选择评分模板'
  } else if (!options.templateIds.includes(values.templateId)) {
    errors.templateId = '所选评分模板不存在，请重新选择'
  }

  Object.assign(
    errors,
    validateSupplierRows(values.suppliers, {
      requireAtLeastOne: options.requireAtLeastOneSupplier === true,
    }),
  )
  return errors
}

export function validateTemplateName(
  name: string,
  existing: { id: string; name: string }[],
  currentId?: string,
): string | null {
  const trimmed = name.trim()
  if (charLength(trimmed) < 2 || charLength(trimmed) > 30) {
    return '请输入 2–30 字的模板名称'
  }
  const lower = normalized(trimmed)
  const duplicate = existing.some(
    (template) => template.id !== currentId && normalized(template.name) === lower,
  )
  if (duplicate) return '模板名称已存在，请更换'
  return null
}

export function weightTotal(rows: TemplateDimensionFormRow[]): number {
  return rows.reduce((sum, row) => {
    const value = row.weight.trim()
    return /^\d+$/.test(value) ? sum + Number(value) : sum
  }, 0)
}

export function validateTemplateValues(
  values: TemplateFormValues,
  options: { existing: { id: string; name: string }[]; currentId?: string },
): FieldErrors {
  const errors: FieldErrors = {}
  const nameError = validateTemplateName(values.name, options.existing, options.currentId)
  if (nameError) errors.name = nameError

  if (values.dimensions.length < MIN_DIMENSIONS) {
    errors.dimensions = `至少需要 ${MIN_DIMENSIONS} 个评分维度`
  } else if (values.dimensions.length > MAX_DIMENSIONS) {
    errors.dimensions = `最多允许 ${MAX_DIMENSIONS} 个评分维度`
  }

  const seen = new Set<string>()
  for (const row of values.dimensions) {
    const key = `dim.${row.id}`
    const name = row.name.trim()
    if (charLength(name) < 1 || charLength(name) > 20) {
      errors[`${key}.name`] = '维度名称需为 1–20 字'
    } else if (seen.has(normalized(name))) {
      errors[`${key}.name`] = '维度名称不能重复'
    } else {
      seen.add(normalized(name))
    }
    const weightText = row.weight.trim()
    if (!/^\d+$/.test(weightText)) {
      errors[`${key}.weight`] = '权重需为 1–100 的整数'
    } else {
      const weight = Number(weightText)
      if (!Number.isInteger(weight) || weight < 1 || weight > 100) {
        errors[`${key}.weight`] = '权重需为 1–100 的整数'
      }
    }
    if (charLength(row.description.trim()) > 100) {
      errors[`${key}.description`] = '维度说明不能超过 100 字'
    }
  }

  if (weightTotal(values.dimensions) !== 100) {
    errors.weightSum = '权重合计必须为 100%'
  }
  return errors
}

export function validateScoreInput(raw: string): string | null {
  const text = raw.trim()
  if (text === '') return null
  if (!/^\d{1,3}$/.test(text)) return '请输入 0–100 的整数'
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    return '请输入 0–100 的整数'
  }
  return null
}

export function parseScoreInput(raw: string): number | null {
  const text = raw.trim()
  if (text === '' || validateScoreInput(text) !== null) return null
  return Number(text)
}

export function validateCommentText(comment: string): string | null {
  if (charLength(comment) > 500) return '总体评语不能超过 500 字'
  return null
}

export function validateReviewComment(comment: string): string | null {
  const trimmed = comment.trim()
  if (charLength(trimmed) < 1) return '请填写复核意见（必填）'
  if (charLength(trimmed) > 500) return '复核意见不能超过 500 字'
  return null
}

export interface ScoreDraftLike {
  supplierId: string
  supplierName: string
  scores: Record<string, string>
  comment: string
}

export interface ScoreValidationResult {
  fieldErrors: FieldErrors
  invalidCount: number
  incomplete: { supplierId: string; supplierName: string; missing: string[]; emptyComment: boolean }[]
  canSave: boolean
  canSubmit: boolean
  reasons: string[]
}

/**
 * 校验评分草稿。invalidCount 阻止保存；incomplete 只在 requireComplete 时阻止保存。
 * canSubmit 要求全部维度合法且评语非空。
 */
export function validateScoreDrafts(
  drafts: ScoreDraftLike[],
  dimensions: TemplateDimension[],
  options: { requireComplete: boolean; requireComments: boolean },
): ScoreValidationResult {
  const fieldErrors: FieldErrors = {}
  const incomplete: ScoreValidationResult['incomplete'] = []
  let invalidCount = 0
  let allComplete = drafts.length > 0
  let allComments = drafts.length > 0
  let commentTooLong = false

  for (const draft of drafts) {
    let missingCount = 0
    for (const dimension of dimensions) {
      const raw = draft.scores[dimension.id] ?? ''
      const error = validateScoreInput(raw)
      if (error) {
        fieldErrors[`score.${draft.supplierId}.${dimension.id}`] = error
        invalidCount += 1
        missingCount += 1
      } else if (raw.trim() === '') {
        missingCount += 1
      }
    }
    const commentError = validateCommentText(draft.comment)
    if (commentError) {
      fieldErrors[`comment.${draft.supplierId}`] = commentError
      commentTooLong = true
    }
    const emptyComment = draft.comment.trim() === ''
    if (emptyComment) {
      allComments = false
      if (options.requireComments) {
        fieldErrors[`comment.${draft.supplierId}`] = '请填写总体评语'
      }
    }
    if (missingCount > 0) {
      allComplete = false
      incomplete.push({
        supplierId: draft.supplierId,
        supplierName: draft.supplierName,
        missing: dimensions
          .filter((dimension) => {
            const raw = draft.scores[dimension.id] ?? ''
            return raw.trim() === '' || validateScoreInput(raw) !== null
          })
          .map((dimension) => dimension.name),
        emptyComment,
      })
    } else if (emptyComment) {
      incomplete.push({
        supplierId: draft.supplierId,
        supplierName: draft.supplierName,
        missing: [],
        emptyComment: true,
      })
    }
  }

  const reasons: string[] = []
  if (invalidCount > 0) reasons.push('存在非法分数，请修正后再操作')
  for (const item of incomplete) {
    if (item.missing.length > 0) {
      reasons.push(
        `${item.supplierName}还有 ${item.missing.length} 个维度未评分（${item.missing.join('、')}）`,
      )
    }
    if (item.emptyComment) reasons.push(`${item.supplierName}的总体评语为空`)
  }
  if (drafts.length === 0) reasons.push('没有可评分的供应商')

  const canSave =
    invalidCount === 0 &&
    !commentTooLong &&
    (!options.requireComplete || (allComplete && allComments))
  const canSubmit = invalidCount === 0 && allComplete && allComments && drafts.length > 0

  return { fieldErrors, invalidCount, incomplete, canSave, canSubmit, reasons }
}
