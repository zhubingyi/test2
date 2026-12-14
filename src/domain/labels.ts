import type {
  Category,
  ProcurementMethod,
  RequirementStatus,
  Role,
} from '../types/models'

export const ROLE_LABELS: Record<Role, string> = {
  buyer: '采购专员',
  reviewer: '审核人',
}

export const STATUS_LABELS: Record<RequirementStatus, string> = {
  draft: '草稿',
  scoring: '评分中',
  pending_review: '待复核',
  completed: '已完成',
}

export const STATUS_DESCRIPTIONS: Record<RequirementStatus, string> = {
  draft: '可编辑需求与供应商名单，并开始评分。',
  scoring: '完成所有供应商的全部维度评分并填写评语后，可提交复核。',
  pending_review: '等待审核人复核评分。',
  completed: '评审已完成，结果与评分只读。',
}

export const CATEGORY_LABELS: Record<Category, string> = {
  goods: '货物类',
  services: '服务类',
  works: '工程类',
}

export const METHOD_LABELS: Record<ProcurementMethod, string> = {
  open_tender: '公开招标',
  invited_tender: '邀请招标',
  competitive_talk: '竞争性谈判',
  inquiry: '询价',
  single_source: '单一来源',
}

export const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS) as [Category, string][]
export const METHOD_OPTIONS = Object.entries(METHOD_LABELS) as [ProcurementMethod, string][]
export const STATUS_OPTIONS = Object.entries(STATUS_LABELS) as [RequirementStatus, string][]

export function roleLabel(role: Role | undefined): string {
  return role ? ROLE_LABELS[role] : '—'
}

export function statusLabel(status: RequirementStatus): string {
  return STATUS_LABELS[status]
}

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category]
}

export function methodLabel(method: ProcurementMethod): string {
  return METHOD_LABELS[method]
}
