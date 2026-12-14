export type Role = 'buyer' | 'reviewer'

export type RequirementStatus = 'draft' | 'scoring' | 'pending_review' | 'completed'

export type Category = 'goods' | 'services' | 'works'

export type ProcurementMethod =
  | 'open_tender'
  | 'invited_tender'
  | 'competitive_talk'
  | 'inquiry'
  | 'single_source'

export interface TemplateDimension {
  id: string
  name: string
  /** 整数 1–100 */
  weight: number
  /** 评分口径，≤100 字 */
  description?: string
}

export interface TemplateVersion {
  version: number
  name: string
  dimensions: TemplateDimension[]
  createdAt: string
}

export interface Template {
  id: string
  isDefault: boolean
  currentVersion: number
  versions: TemplateVersion[]
  createdAt: string
  updatedAt: string
}

export interface Supplier {
  id: string
  name: string
  quoteAmount?: number
  contact?: string
  remark?: string
  /** key = dimension.id；缺失 key 表示未评分，0 是合法分数 */
  scores: Record<string, number>
  /** 总体评语，≤500 字 */
  comment: string
  scoreUpdatedBy?: Role
  scoreUpdatedAt?: string
}

export interface Requirement {
  id: string
  code: string
  name: string
  category: Category
  department: string
  owner: string
  budget: number
  method: ProcurementMethod
  expectedDeliveryDate: string
  description: string
  status: RequirementStatus
  templateId?: string
  templateSnapshot?: {
    templateId: string
    name: string
    version: number
    dimensions: TemplateDimension[]
  }
  suppliers: Supplier[]
  createdAt: string
  updatedAt: string
  submittedAt?: string
  reviewedBy?: Role
  reviewedAt?: string
  reviewComment?: string
  lastReturnReason?: string
  lastReturnedAt?: string
}

export interface AppData {
  schemaVersion: 1
  templates: Template[]
  requirements: Requirement[]
  counters: Record<string, number>
  seededAt: string
  lastUpdatedAt: string
}

export interface SupplierFormRow {
  id: string
  /** 是否来自已持久化数据；用于删除确认 */
  persisted: boolean
  name: string
  quoteAmount: string
  contact: string
  remark: string
}

export interface RequirementFormValues {
  name: string
  department: string
  owner: string
  category: Category | ''
  budget: string
  method: ProcurementMethod | ''
  expectedDeliveryDate: string
  description: string
  templateId: string
  suppliers: SupplierFormRow[]
}

export interface TemplateDimensionFormRow {
  id: string
  name: string
  weight: string
  description: string
}

export interface TemplateFormValues {
  name: string
  dimensions: TemplateDimensionFormRow[]
}

export interface ScoreDraft {
  supplierId: string
  /** 用户原始输入；空字符串表示未评分 */
  scores: Record<string, string>
  comment: string
}

export type FieldErrors = Record<string, string>

export type Result<T = void> =
  | { ok: true; value: T; persisted?: boolean }
  | { ok: false; message: string; fieldErrors?: FieldErrors; persisted?: boolean }

export interface Completion {
  filled: number
  total: number
  missing: TemplateDimension[]
  complete: boolean
}

export interface RankedSupplier {
  supplier: Supplier
  totalRaw: number
  totalText: string
  rank: number
}

export interface UnrankedSupplier {
  supplier: Supplier
  missing: TemplateDimension[]
  completion: Completion
}

export interface RankingResult {
  ranked: RankedSupplier[]
  unranked: UnrankedSupplier[]
}
