import type { Requirement, Role } from '../types/models'
import { hasAllScores } from './scoring'

export type Action =
  | 'createRequirement'
  | 'editRequirement'
  | 'deleteRequirement'
  | 'startScoring'
  | 'saveScores'
  | 'submitReview'
  | 'reviewScores'
  | 'returnForChanges'
  | 'completeReview'
  | 'exportExcel'
  | 'editTemplates'
  | 'resetDemoData'

/** 基于角色、状态判断某动作是否被允许（不含表单完整性等业务前置条件）。 */
export function can(action: Action, role: Role, requirement?: Requirement): boolean {
  switch (action) {
    case 'createRequirement':
      return role === 'buyer'
    case 'editRequirement':
      return role === 'buyer' && requirement?.status === 'draft'
    case 'deleteRequirement':
      return role === 'buyer' && requirement?.status === 'draft'
    case 'startScoring':
      return role === 'buyer' && requirement?.status === 'draft'
    case 'saveScores':
      return (
        (role === 'buyer' && requirement?.status === 'scoring') ||
        (role === 'reviewer' && requirement?.status === 'pending_review')
      )
    case 'submitReview':
      return role === 'buyer' && requirement?.status === 'scoring'
    case 'reviewScores':
      return role === 'reviewer' && requirement?.status === 'pending_review'
    case 'returnForChanges':
      return role === 'reviewer' && requirement?.status === 'pending_review'
    case 'completeReview':
      return role === 'reviewer' && requirement?.status === 'pending_review'
    case 'exportExcel':
      return requirement?.status === 'completed'
    case 'editTemplates':
      return role === 'buyer'
    case 'resetDemoData':
      return true
  }
}

function missingScoreReason(requirement: Requirement): string | null {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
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
      return `${supplier.name}还有 ${missingNames.length} 个维度未评分（${missingNames.join('、')}）`
    }
    if (supplier.comment.trim() === '') {
      return `${supplier.name}的总体评语为空`
    }
  }
  return null
}

/** 返回按钮禁用原因；null 表示可执行。文案会直接展示给用户。 */
export function actionDisabledReason(
  action: Action,
  role: Role,
  requirement?: Requirement,
): string | null {
  if (!can(action, role, requirement)) {
    switch (action) {
      case 'createRequirement':
        return role === 'reviewer' ? '审核人不能新建采购需求' : '当前角色不能新建采购需求'
      case 'editRequirement':
        return role === 'reviewer'
          ? '审核人无权编辑采购需求'
          : '仅草稿状态可编辑需求'
      case 'deleteRequirement':
        return role === 'reviewer' ? '审核人无权删除采购需求' : '仅草稿状态可删除需求'
      case 'startScoring':
        return role === 'reviewer' ? '审核人不能开始评分' : '仅草稿状态可开始评分'
      case 'saveScores':
        if (role === 'buyer') return '仅评分中状态可保存评分'
        return '仅待复核状态可保存复核评分'
      case 'submitReview':
        return role === 'reviewer' ? '审核人不能提交复核' : '仅评分中状态可提交复核'
      case 'reviewScores':
        return role === 'buyer' ? '仅审核人可复核评分' : '仅待复核状态可复核评分'
      case 'returnForChanges':
        return role === 'buyer' ? '仅审核人可退回修改' : '仅待复核状态可退回修改'
      case 'completeReview':
        return role === 'buyer' ? '仅审核人可确认完成' : '仅待复核状态可确认完成'
      case 'exportExcel':
        return '完成复核后才能导出 Excel'
      case 'editTemplates':
        return role === 'reviewer' ? '审核人只能查看模板' : '当前角色不能编辑模板'
      case 'resetDemoData':
        return null
    }
  }

  if (action === 'startScoring' && requirement) {
    if (!requirement.templateId && !requirement.templateSnapshot) {
      return '请先选择评分模板'
    }
    if (requirement.suppliers.length === 0) {
      return '请至少添加一家供应商/投标方案后才能开始评分'
    }
  }

  if (
    (action === 'submitReview' || action === 'completeReview') &&
    requirement
  ) {
    if (requirement.suppliers.length === 0) return '没有可提交的供应商评分'
    const reason = missingScoreReason(requirement)
    if (reason) return reason
  }

  return null
}

export type RouteAccess =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'missing' }

export type RequirementRouteSection = 'new' | 'detail' | 'edit' | 'score' | 'result'

/** 直接路由访问的统一判定；页面据此渲染无权限面板或重定向。 */
export function resolveRequirementAccess(
  section: RequirementRouteSection,
  role: Role,
  requirement?: Requirement,
): RouteAccess {
  if (section === 'new') {
    return role === 'buyer'
      ? { kind: 'allow' }
      : { kind: 'deny', reason: '审核人不能新建采购需求。请切换为采购专员后重试。' }
  }
  if (!requirement) return { kind: 'missing' }
  if (section === 'detail') return { kind: 'allow' }
  if (section === 'edit') {
    if (role === 'reviewer') {
      return { kind: 'deny', reason: '审核人无权编辑采购需求。' }
    }
    if (requirement.status !== 'draft') {
      return { kind: 'allow' }
    }
    return { kind: 'allow' }
  }
  if (section === 'score') {
    if (requirement.status === 'draft') {
      return { kind: 'redirect', to: `/requirements/${requirement.id}` }
    }
    return { kind: 'allow' }
  }
  if (section === 'result') {
    if (requirement.status === 'draft') {
      return { kind: 'redirect', to: `/requirements/${requirement.id}/edit` }
    }
    return { kind: 'allow' }
  }
  return { kind: 'allow' }
}
