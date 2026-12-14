import { reactive } from 'vue'
import type {
  AppData,
  FieldErrors,
  Requirement,
  RequirementFormValues,
  Result,
  Role,
  ScoreDraft,
  Supplier,
  Template,
  TemplateDimension,
  TemplateFormValues,
  TemplateVersion,
} from '../types/models'
import {
  commitRequirementCounter,
  nextRequirementCode,
} from '../domain/codes'
import { charLength, todayLocalISO } from '../domain/format'
import { can } from '../domain/permissions'
import { hasAllScores } from '../domain/scoring'
import {
  validateRequirementValues,
  validateReviewComment,
  validateScoreDrafts,
  validateTemplateValues,
} from '../domain/validation'
import {
  getBrowserStorage,
  createStorage,
  type LoadStatus,
  type StorageLike,
} from '../data/storage'
import { createSeedData } from '../data/seed'
import { createId } from '../utils/id'

export interface StoreState {
  data: AppData
  role: Role
  storageStatus: LoadStatus
  warning: string | null
  persistWarning: string | null
  ready: boolean
}

export interface SaveScoresOutcome {
  savedAt: string
  /** 实际发生变化的供应商数量；0 表示没有需要保存的修改。 */
  changedSuppliers: number
}

export interface TemplateSaveOutcome {
  template: Template
  changed: boolean
}

function cloneData(data: AppData): AppData {
  return JSON.parse(JSON.stringify(data)) as AppData
}

export function currentTemplateVersion(template: Template): TemplateVersion | undefined {
  return template.versions.find((version) => version.version === template.currentVersion)
}

export function templateDisplayName(template: Template): string {
  return currentTemplateVersion(template)?.name ?? template.id
}

export function requiredTemplateDimensions(requirement: Requirement): TemplateDimension[] {
  return requirement.templateSnapshot?.dimensions ?? []
}

function scoresEqual(
  left: Record<string, number>,
  right: Record<string, number>,
): boolean {
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => right[key] === left[key])
  )
}

export function createAppStore(
  storageLike: StorageLike | null = getBrowserStorage(),
  now: () => Date = () => new Date(),
) {
  const persistence = createStorage(storageLike, now)
  const loaded = persistence.load()
  const state = reactive<StoreState>({
    data: loaded.data,
    role: persistence.loadRole(),
    storageStatus: loaded.status,
    warning: loaded.warning ?? null,
    persistWarning: null,
    ready: true,
  })

  function nowIso(): string {
    return now().toISOString()
  }

  function findRequirement(id: string): Requirement | undefined {
    return state.data.requirements.find((requirement) => requirement.id === id)
  }

  function findTemplate(id: string): Template | undefined {
    return state.data.templates.find((template) => template.id === id)
  }

  function templateReferenceCount(templateId: string): number {
    return state.data.requirements.filter(
      (requirement) => requirement.templateId === templateId,
    ).length
  }

  function templateOptions(): { id: string; name: string; version: number }[] {
    return state.data.templates
      .map((template) => {
        const version = currentTemplateVersion(template)
        return version
          ? {
              id: template.id,
              name: version.name,
              version: template.currentVersion,
            }
          : null
      })
      .filter((item): item is { id: string; name: string; version: number } => item !== null)
  }

  /**
   * 事务式写入：先克隆数据并修改，写盘成功后才提交到内存。
   * 写盘失败时保留表单/内存原状态，返回失败，绝不假装保存成功。
   */
  function mutate<T>(mutator: (draft: AppData) => T, timestamp = nowIso()): Result<T> {
    const draft = cloneData(state.data)
    let value: T
    try {
      value = mutator(draft)
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : '操作失败，请重试',
      }
    }
    draft.lastUpdatedAt = timestamp
    const saveResult = persistence.save(draft)
    if (!saveResult.ok) {
      state.persistWarning =
        '保存到本机浏览器失败（可能是存储空间不足）。当前修改未提交，请重试或导出备份。'
      return {
        ok: false,
        message: '保存到本机浏览器失败，请检查存储空间后重试。',
      }
    }
    if (!saveResult.persisted) {
      state.persistWarning =
        '浏览器本地存储不可用，当前操作只在内存中生效，刷新后将丢失。'
    } else {
      state.persistWarning = null
    }
    state.data = draft
    if (state.storageStatus === 'unavailable' && saveResult.persisted) {
      state.storageStatus = 'ok'
    }
    return { ok: true, value, persisted: saveResult.persisted }
  }

  function setRole(role: Role): Result {
    state.role = role
    const result = persistence.saveRole(role)
    if (!result.persisted) {
      state.persistWarning =
        '角色选择无法写入本地存储，刷新后将恢复默认角色（采购专员）。'
    }
    return { ok: true, value: undefined, persisted: result.persisted }
  }

  function dismissWarnings(): void {
    state.warning = null
    state.persistWarning = null
  }

  function buildSuppliers(values: RequirementFormValues): Supplier[] {
    return values.suppliers.map((row) => ({
      id: row.id,
      name: row.name.trim(),
      quoteAmount: row.quoteAmount.trim() === '' ? undefined : Number(row.quoteAmount.trim()),
      contact: row.contact.trim() === '' ? undefined : row.contact.trim(),
      remark: row.remark.trim() === '' ? undefined : row.remark.trim(),
      scores: {},
      comment: '',
    }))
  }

  function validateRequirementForm(
    values: RequirementFormValues,
    requireAtLeastOneSupplier = false,
  ): FieldErrors {
    return validateRequirementValues(values, {
      today: todayLocalISO(now()),
      templateIds: state.data.templates.map((template) => template.id),
      requireAtLeastOneSupplier,
    })
  }

  function createRequirement(values: RequirementFormValues): Result<Requirement> {
    if (!can('createRequirement', state.role)) {
      return { ok: false, message: '审核人不能新建采购需求' }
    }
    const errors = validateRequirementForm(values)
    if (Object.keys(errors).length > 0) {
      return { ok: false, message: '请修正表单中的错误', fieldErrors: errors }
    }
    const timestamp = nowIso()
    const date = now()
    const id = createId('req')
    const outcome = mutate((draft) => {
      const { code, counter } = nextRequirementCode(draft, date)
      commitRequirementCounter(draft, date, counter)
      const requirement: Requirement = {
        id,
        code,
        name: values.name.trim(),
        category: values.category as Requirement['category'],
        department: values.department.trim(),
        owner: values.owner.trim(),
        budget: Number(values.budget),
        method: values.method as Requirement['method'],
        expectedDeliveryDate: values.expectedDeliveryDate,
        description: values.description.trim(),
        status: 'draft',
        templateId: values.templateId,
        suppliers: buildSuppliers(values),
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      draft.requirements.unshift(requirement)
      return requirement
    }, timestamp)
    return outcome
  }

  function updateRequirement(
    id: string,
    values: RequirementFormValues,
  ): Result<Requirement> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('editRequirement', state.role, requirement)) {
      return {
        ok: false,
        message:
          state.role === 'reviewer' ? '审核人无权编辑采购需求' : '仅草稿状态可编辑需求',
      }
    }
    const errors = validateRequirementForm(values)
    if (Object.keys(errors).length > 0) {
      return { ok: false, message: '请修正表单中的错误', fieldErrors: errors }
    }
    const timestamp = nowIso()
    const outcome = mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      target.name = values.name.trim()
      target.category = values.category as Requirement['category']
      target.department = values.department.trim()
      target.owner = values.owner.trim()
      target.budget = Number(values.budget)
      target.method = values.method as Requirement['method']
      target.expectedDeliveryDate = values.expectedDeliveryDate
      target.description = values.description.trim()
      target.templateId = values.templateId
      target.suppliers = values.suppliers.map((row) => {
        const existing = target.suppliers.find((supplier) => supplier.id === row.id)
        return {
          id: row.id,
          name: row.name.trim(),
          quoteAmount:
            row.quoteAmount.trim() === '' ? undefined : Number(row.quoteAmount.trim()),
          contact: row.contact.trim() === '' ? undefined : row.contact.trim(),
          remark: row.remark.trim() === '' ? undefined : row.remark.trim(),
          scores: existing?.scores ?? {},
          comment: existing?.comment ?? '',
          scoreUpdatedBy: existing?.scoreUpdatedBy,
          scoreUpdatedAt: existing?.scoreUpdatedAt,
        }
      })
      target.updatedAt = timestamp
      return target
    }, timestamp)
    return outcome
  }

  function deleteRequirement(id: string): Result {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('deleteRequirement', state.role, requirement)) {
      return {
        ok: false,
        message: state.role === 'reviewer' ? '审核人无权删除采购需求' : '仅草稿状态可删除需求',
      }
    }
    return mutate((draft) => {
      draft.requirements = draft.requirements.filter((item) => item.id !== id)
    })
  }

  function startScoring(id: string): Result<Requirement> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('startScoring', state.role, requirement)) {
      return {
        ok: false,
        message: state.role === 'reviewer' ? '审核人不能开始评分' : '仅草稿状态可开始评分',
      }
    }
    if (!requirement.templateId) {
      return { ok: false, message: '请先选择评分模板' }
    }
    const template = findTemplate(requirement.templateId)
    if (!template) return { ok: false, message: '所选评分模板不存在' }
    const version = currentTemplateVersion(template)
    if (!version) return { ok: false, message: '评分模板版本数据异常' }
    if (requirement.suppliers.length === 0) {
      return { ok: false, message: '请至少添加一家供应商/投标方案后才能开始评分' }
    }
    const timestamp = nowIso()
    return mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      target.templateSnapshot = {
        templateId: template.id,
        name: version.name,
        version: version.version,
        dimensions: version.dimensions.map((dimension) => ({ ...dimension })),
      }
      target.status = 'scoring'
      target.updatedAt = timestamp
      return target
    }, timestamp)
  }

  function saveScores(
    id: string,
    drafts: ScoreDraft[],
  ): Result<SaveScoresOutcome> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('saveScores', state.role, requirement)) {
      return {
        ok: false,
        message:
          state.role === 'reviewer'
            ? '仅待复核状态可保存复核评分'
            : '仅评分中状态可保存评分',
      }
    }
    const dimensions = requiredTemplateDimensions(requirement)
    if (dimensions.length === 0) {
      return { ok: false, message: '评分模板快照缺失，无法保存' }
    }
    const reviewerMode = state.role === 'reviewer'
    const missingSupplier = requirement.suppliers.find(
      (supplier) => !drafts.some((draft) => draft.supplierId === supplier.id),
    )
    if (missingSupplier) {
      return {
        ok: false,
        message: `缺少供应商「${missingSupplier.name}」的评分数据，请刷新后重试`,
      }
    }
    // 将原始输入转换为评分草稿结构，供统一校验。
    const validation = validateScoreDrafts(
      drafts.map((draft) => ({
        supplierId: draft.supplierId,
        supplierName:
          requirement.suppliers.find((supplier) => supplier.id === draft.supplierId)?.name ??
          '未知供应商',
        scores: draft.scores,
        comment: draft.comment,
      })),
      dimensions,
      { requireComplete: reviewerMode, requireComments: reviewerMode },
    )
    if (!validation.canSave) {
      return {
        ok: false,
        message: validation.reasons[0] ?? '评分数据不合法，请修正后再保存',
        fieldErrors: validation.fieldErrors,
      }
    }
    const timestamp = nowIso()
    const normalized = drafts.map((scoreDraft) => {
      const scores: Record<string, number> = {}
      for (const dimension of dimensions) {
        const raw = scoreDraft.scores[dimension.id] ?? ''
        if (raw.trim() === '') continue
        scores[dimension.id] = Number(raw.trim())
      }
      return {
        supplierId: scoreDraft.supplierId,
        scores,
        comment: scoreDraft.comment,
      }
    })
    const changedSupplierIds = new Set<string>()
    for (const item of normalized) {
      const supplier = requirement.suppliers.find((entry) => entry.id === item.supplierId)
      if (!supplier) continue
      if (!scoresEqual(supplier.scores, item.scores) || supplier.comment !== item.comment) {
        changedSupplierIds.add(item.supplierId)
      }
    }
    // 复核人未改动任何分数/评语时不应留下“已调整”的审计痕迹。
    if (changedSupplierIds.size === 0) {
      return { ok: true, value: { savedAt: timestamp, changedSuppliers: 0 } }
    }
    const outcome = mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      for (const scoreDraft of normalized) {
        if (!changedSupplierIds.has(scoreDraft.supplierId)) continue
        const supplier = target.suppliers.find((item) => item.id === scoreDraft.supplierId)
        if (!supplier) continue
        supplier.scores = scoreDraft.scores
        supplier.comment = scoreDraft.comment
        supplier.scoreUpdatedBy = state.role
        supplier.scoreUpdatedAt = timestamp
      }
      target.updatedAt = timestamp
      return { savedAt: timestamp, changedSuppliers: changedSupplierIds.size }
    }, timestamp)
    return outcome
  }

  function submitReview(id: string): Result<Requirement> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('submitReview', state.role, requirement)) {
      return {
        ok: false,
        message: state.role === 'reviewer' ? '审核人不能提交复核' : '仅评分中状态可提交复核',
      }
    }
    const dimensions = requiredTemplateDimensions(requirement)
    if (requirement.suppliers.length === 0) {
      return { ok: false, message: '没有可提交的供应商评分' }
    }
    for (const supplier of requirement.suppliers) {
      if (!hasAllScores(supplier, dimensions)) {
        const missingNames = dimensions
          .filter((dimension) => {
            const score = supplier.scores[dimension.id]
            return !(
              Object.prototype.hasOwnProperty.call(supplier.scores, dimension.id) &&
              Number.isInteger(score) &&
              score >= 0 &&
              score <= 100
            )
          })
          .map((dimension) => dimension.name)
        return {
          ok: false,
          message: `${supplier.name}还有 ${missingNames.length} 个维度未评分（${missingNames.join('、')}）`,
        }
      }
      if (supplier.comment.trim() === '') {
        return { ok: false, message: `${supplier.name}的总体评语为空` }
      }
    }
    const timestamp = nowIso()
    return mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      target.status = 'pending_review'
      target.submittedAt = timestamp
      target.reviewedBy = undefined
      target.reviewedAt = undefined
      target.reviewComment = undefined
      target.updatedAt = timestamp
      return target
    }, timestamp)
  }

  function returnForChanges(id: string, comment: string): Result<Requirement> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('returnForChanges', state.role, requirement)) {
      return {
        ok: false,
        message: state.role === 'buyer' ? '仅审核人可退回修改' : '仅待复核状态可退回修改',
      }
    }
    const error = validateReviewComment(comment)
    if (error) return { ok: false, message: error }
    const timestamp = nowIso()
    const trimmed = comment.trim()
    return mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      target.status = 'scoring'
      target.lastReturnReason = trimmed
      target.lastReturnedAt = timestamp
      target.reviewComment = trimmed
      target.reviewedBy = undefined
      target.reviewedAt = undefined
      target.updatedAt = timestamp
      return target
    }, timestamp)
  }

  function completeReview(id: string, comment = ''): Result<Requirement> {
    const requirement = findRequirement(id)
    if (!requirement) return { ok: false, message: '需求不存在或已删除' }
    if (!can('completeReview', state.role, requirement)) {
      return {
        ok: false,
        message: state.role === 'buyer' ? '仅审核人可确认完成' : '仅待复核状态可确认完成',
      }
    }
    const dimensions = requiredTemplateDimensions(requirement)
    if (requirement.suppliers.length === 0) {
      return { ok: false, message: '没有可确认的供应商评分' }
    }
    for (const supplier of requirement.suppliers) {
      if (!hasAllScores(supplier, dimensions)) {
        return { ok: false, message: `${supplier.name}的评分尚未完成` }
      }
      if (supplier.comment.trim() === '') {
        return { ok: false, message: `${supplier.name}的总体评语为空` }
      }
    }
    const trimmed = comment.trim()
    if (charLength(trimmed) > 500) {
      return { ok: false, message: '复核意见不能超过 500 字' }
    }
    const timestamp = nowIso()
    return mutate((draft) => {
      const target = draft.requirements.find((item) => item.id === id)
      if (!target) throw new Error('需求不存在或已删除')
      target.status = 'completed'
      target.reviewedBy = 'reviewer'
      target.reviewedAt = timestamp
      target.reviewComment = trimmed === '' ? undefined : trimmed
      target.updatedAt = timestamp
      return target
    }, timestamp)
  }

  function createTemplate(values: TemplateFormValues): Result<Template> {
    if (!can('editTemplates', state.role)) {
      return { ok: false, message: '审核人只能查看模板' }
    }
    const existing = state.data.templates.map((template) => ({
      id: template.id,
      name: templateDisplayName(template),
    }))
    const errors = validateTemplateValues(values, { existing })
    if (Object.keys(errors).length > 0) {
      return { ok: false, message: '请修正模板配置', fieldErrors: errors }
    }
    const timestamp = nowIso()
    const id = createId('tpl')
    const dimensions: TemplateDimension[] = values.dimensions.map((row) => ({
      id: row.id,
      name: row.name.trim(),
      weight: Number(row.weight),
      description: row.description.trim() === '' ? undefined : row.description.trim(),
    }))
    return mutate((draft) => {
      const template: Template = {
        id,
        isDefault: false,
        currentVersion: 1,
        versions: [
          {
            version: 1,
            name: values.name.trim(),
            dimensions,
            createdAt: timestamp,
          },
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      draft.templates.push(template)
      return template
    }, timestamp)
  }

  function updateTemplate(
    id: string,
    values: TemplateFormValues,
  ): Result<TemplateSaveOutcome> {
    if (!can('editTemplates', state.role)) {
      return { ok: false, message: '审核人只能查看模板' }
    }
    const template = findTemplate(id)
    if (!template) return { ok: false, message: '模板不存在或已删除' }
    const existing = state.data.templates.map((item) => ({
      id: item.id,
      name: templateDisplayName(item),
    }))
    const errors = validateTemplateValues(values, { existing, currentId: id })
    if (Object.keys(errors).length > 0) {
      return { ok: false, message: '请修正模板配置', fieldErrors: errors }
    }
    const current = currentTemplateVersion(template)
    if (!current) return { ok: false, message: '模板版本数据异常' }
    const dimensions: TemplateDimension[] = values.dimensions.map((row) => ({
      id: row.id,
      name: row.name.trim(),
      weight: Number(row.weight),
      description: row.description.trim() === '' ? undefined : row.description.trim(),
    }))
    const changed =
      current.name !== values.name.trim() ||
      JSON.stringify(current.dimensions) !== JSON.stringify(dimensions)
    if (!changed) {
      return { ok: true, value: { template, changed: false } }
    }
    const timestamp = nowIso()
    return mutate((draft) => {
      const target = draft.templates.find((item) => item.id === id)
      if (!target) throw new Error('模板不存在或已删除')
      const nextVersion = target.currentVersion + 1
      target.currentVersion = nextVersion
      target.versions.push({
        version: nextVersion,
        name: values.name.trim(),
        dimensions,
        createdAt: timestamp,
      })
      target.updatedAt = timestamp
      return { template: target, changed: true }
    }, timestamp)
  }

  function resetDefaultTemplate(id: string): Result<TemplateSaveOutcome> {
    if (!can('editTemplates', state.role)) {
      return { ok: false, message: '审核人只能查看模板' }
    }
    const template = findTemplate(id)
    if (!template) return { ok: false, message: '模板不存在或已删除' }
    if (!template.isDefault) return { ok: false, message: '仅内置默认模板可重置' }
    const current = currentTemplateVersion(template)
    if (!current) return { ok: false, message: '模板版本数据异常' }
    const seedDefault = createSeedData().templates.find((item) => item.isDefault)
    const seedVersion = seedDefault?.versions[0]
    if (!seedVersion) return { ok: false, message: '默认模板种子数据缺失' }
    const timestamp = nowIso()
    return mutate((draft) => {
      const target = draft.templates.find((item) => item.id === id)
      if (!target) throw new Error('模板不存在或已删除')
      const nextVersion = target.currentVersion + 1
      target.currentVersion = nextVersion
      target.versions.push({
        version: nextVersion,
        name: seedVersion.name,
        dimensions: seedVersion.dimensions.map((dimension) => ({ ...dimension })),
        createdAt: timestamp,
      })
      target.updatedAt = timestamp
      return { template: target, changed: true }
    }, timestamp)
  }

  function duplicateTemplate(id: string): Result<Template> {
    if (!can('editTemplates', state.role)) {
      return { ok: false, message: '审核人只能查看模板' }
    }
    const template = findTemplate(id)
    if (!template) return { ok: false, message: '模板不存在或已删除' }
    const current = currentTemplateVersion(template)
    if (!current) return { ok: false, message: '模板版本数据异常' }
    const existingNames = new Set(
      state.data.templates.map((item) => templateDisplayName(item).toLocaleLowerCase('zh-CN')),
    )
    let name = `${current.name} 副本`
    let index = 2
    while (existingNames.has(name.toLocaleLowerCase('zh-CN'))) {
      name = `${current.name} 副本 ${index}`
      index += 1
    }
    const timestamp = nowIso()
    const newId = createId('tpl')
    return mutate((draft) => {
      const copied: Template = {
        id: newId,
        isDefault: false,
        currentVersion: 1,
        versions: [
          {
            version: 1,
            name,
            dimensions: current.dimensions.map((dimension) => ({ ...dimension })),
            createdAt: timestamp,
          },
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      draft.templates.push(copied)
      return copied
    }, timestamp)
  }

  function deleteTemplate(id: string): Result {
    if (!can('editTemplates', state.role)) {
      return { ok: false, message: '审核人只能查看模板' }
    }
    const template = findTemplate(id)
    if (!template) return { ok: false, message: '模板不存在或已删除' }
    if (template.isDefault) return { ok: false, message: '内置默认模板不可删除' }
    const references = templateReferenceCount(id)
    if (references > 0) {
      return { ok: false, message: `该模板被 ${references} 个需求引用，不能删除` }
    }
    return mutate((draft) => {
      draft.templates = draft.templates.filter((item) => item.id !== id)
    })
  }

  function resetDemoData(): Result<AppData> {
    const { data, result } = persistence.resetDemoData()
    state.data = data
    state.storageStatus = result.persisted ? 'seeded' : 'unavailable'
    if (!result.persisted) {
      state.persistWarning =
        '演示数据已恢复到内存，但未能写入本地存储，刷新后将再次恢复。'
    } else {
      state.persistWarning = null
    }
    state.warning = null
    return { ok: true, value: data, persisted: result.persisted }
  }

  return {
    state,
    now,
    findRequirement,
    findTemplate,
    currentTemplateVersion,
    templateDisplayName,
    templateReferenceCount,
    templateOptions,
    validateRequirementForm,
    setRole,
    dismissWarnings,
    createRequirement,
    updateRequirement,
    deleteRequirement,
    startScoring,
    saveScores,
    submitReview,
    returnForChanges,
    completeReview,
    createTemplate,
    updateTemplate,
    resetDefaultTemplate,
    duplicateTemplate,
    deleteTemplate,
    resetDemoData,
  }
}

export type AppStore = ReturnType<typeof createAppStore>

let singleton: AppStore | null = null

export function useAppStore(): AppStore {
  if (!singleton) singleton = createAppStore()
  return singleton
}

/** 仅测试使用：替换单例或重置。 */
export function setAppStoreForTesting(store: AppStore | null): void {
  singleton = store
}
