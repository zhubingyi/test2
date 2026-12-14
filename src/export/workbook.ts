import type {
  Requirement,
  Role,
  Supplier,
  TemplateDimension,
} from '../types/models'
import {
  CATEGORY_LABELS,
  METHOD_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from '../domain/labels'
import { formatDateTime, sanitizeFileName } from '../domain/format'
import { hasAllScores } from '../domain/scoring'
import { rankSuppliers } from '../domain/ranking'

export type ExportCell = {
  value?: string | number | null
  type?: StringConstructor | NumberConstructor
  format?: string
  fontWeight?: 'bold'
  fontSize?: number
  backgroundColor?: string
  textColor?: string
  align?: 'left' | 'center' | 'right'
  alignVertical?: 'top' | 'center' | 'bottom'
  wrap?: boolean
  columnSpan?: number
}

export type ExportRow = (ExportCell | string | number | null)[]

export interface ExportSheet {
  sheet: string
  data: ExportRow[]
  columns?: { width?: number }[]
  stickyRowsCount?: number
  showGridLines?: boolean
}

/** 所有用户文本显式按 String + “@” 文本格式写入，避免被解释为公式。 */
export function textCell(value: string | undefined | null, wrap = false): ExportCell {
  return {
    value: value ?? '',
    type: String,
    format: '@',
    wrap,
    alignVertical: 'top',
  }
}

export function numberCell(value: number, format = '0.00'): ExportCell {
  return { value, type: Number, format, align: 'right' }
}

function headerCell(value: string): ExportCell {
  return {
    value,
    type: String,
    format: '@',
    fontWeight: 'bold',
    backgroundColor: '#123a6b',
    textColor: '#ffffff',
    align: 'center',
    alignVertical: 'center',
    wrap: true,
  }
}

function boldLabel(value: string): ExportCell {
  return { value, type: String, format: '@', fontWeight: 'bold' }
}

function padRow(cells: ExportRow, columnCount: number): ExportRow {
  const row = [...cells]
  while (row.length < columnCount) row.push(null)
  return row
}

function completedSuppliers(requirement: Requirement): Supplier[] {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  return requirement.suppliers.filter((supplier) => hasAllScores(supplier, dimensions))
}

/** 导出前二次校验；返回 null 表示允许导出。 */
export function exportBlockedReason(requirement: Requirement): string | null {
  if (requirement.status !== 'completed') return '完成复核后才能导出 Excel'
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  if (dimensions.length === 0) return '评分模板快照缺失，无法导出'
  if (requirement.suppliers.length === 0) return '没有可导出的供应商评分'
  for (const supplier of requirement.suppliers) {
    if (!hasAllScores(supplier, dimensions)) {
      return `${supplier.name}的评分尚未完成，无法导出`
    }
    if (supplier.comment.trim() === '') {
      return `${supplier.name}的总体评语为空，无法导出`
    }
  }
  return null
}

export function buildFileName(requirement: Requirement, date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  const stamp = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`
  return sanitizeFileName(`采购评分表_${requirement.code}_${stamp}.xlsx`)
}

function infoRow(label: string, value: ExportCell): ExportRow {
  return [boldLabel(label), value]
}

export function buildRankingSheet(
  requirement: Requirement,
  exportRole: Role,
  exportedAt: Date,
): ExportSheet {
  const snapshot = requirement.templateSnapshot
  const dimensions = snapshot?.dimensions ?? []
  const ranking = rankSuppliers(completedSuppliers(requirement), dimensions)
  const totalColumns = 3 + dimensions.length + 2
  const rows: ExportRow[] = []

  rows.push(
    padRow(
      [
        {
          value: `${requirement.name} 采购评分表`,
          type: String,
          format: '@',
          fontWeight: 'bold',
          fontSize: 14,
          columnSpan: totalColumns,
        },
      ],
      totalColumns,
    ),
  )
  rows.push([])
  rows.push(infoRow('需求编号', textCell(requirement.code)))
  rows.push(infoRow('采购部门', textCell(requirement.department)))
  rows.push(infoRow('负责人', textCell(requirement.owner)))
  rows.push(infoRow('采购类别', textCell(CATEGORY_LABELS[requirement.category])))
  rows.push(infoRow('预算金额（元）', numberCell(requirement.budget, '#,##0.00')))
  rows.push(infoRow('采购方式', textCell(METHOD_LABELS[requirement.method])))
  rows.push(
    infoRow(
      '评分模板',
      textCell(
        snapshot
          ? `${snapshot.name}（v${snapshot.version}）`
          : '模板快照缺失',
      ),
    ),
  )
  rows.push(infoRow('需求状态', textCell(STATUS_LABELS[requirement.status])))
  rows.push(infoRow('复核人', textCell(ROLE_LABELS[requirement.reviewedBy ?? 'reviewer'])))
  rows.push(infoRow('复核时间', textCell(formatDateTime(requirement.reviewedAt))))
  rows.push(infoRow('导出时间', textCell(formatDateTime(exportedAt.toISOString()))))
  rows.push(infoRow('导出角色', textCell(ROLE_LABELS[exportRole])))
  rows.push([])

  const headerRow: ExportRow = [
    headerCell('排名'),
    headerCell('供应商/投标方案'),
    ...dimensions.map((dimension) =>
      headerCell(`${dimension.name}（${dimension.weight}%）`),
    ),
    headerCell('加权总分'),
    headerCell('总体评语'),
    headerCell('复核意见'),
  ]
  rows.push(padRow(headerRow, totalColumns))

  for (const entry of ranking.ranked) {
    const dimensionScores = dimensions.map((dimension) => {
      const score = entry.supplier.scores[dimension.id]
      return numberCell(score, '0')
    })
    rows.push(
      padRow(
        [
          numberCell(entry.rank, '0'),
          textCell(entry.supplier.name),
          ...dimensionScores,
          numberCell(entry.totalRaw / 100, '0.00'),
          textCell(entry.supplier.comment, true),
          textCell(requirement.reviewComment ?? '', true),
        ],
        totalColumns,
      ),
    )
  }

  const columns = [
    { width: 8 },
    { width: 24 },
    ...dimensions.map(() => ({ width: 14 })),
    { width: 11 },
    { width: 40 },
    { width: 32 },
  ]

  return {
    sheet: '排名汇总',
    data: rows,
    columns,
    stickyRowsCount: 16,
    showGridLines: false,
  }
}

export function buildDetailSheet(requirement: Requirement): ExportSheet {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  const ranking = rankSuppliers(completedSuppliers(requirement), dimensions)
  const rows: ExportRow[] = [
    [
      headerCell('需求编号'),
      headerCell('供应商/投标方案'),
      headerCell('维度'),
      headerCell('权重（%）'),
      headerCell('得分'),
      headerCell('加权得分'),
      headerCell('总体评语'),
    ],
  ]

  for (const entry of ranking.ranked) {
    for (const dimension of dimensions) {
      const score = entry.supplier.scores[dimension.id]
      rows.push([
        textCell(requirement.code),
        textCell(entry.supplier.name),
        textCell(dimension.name),
        numberCell(dimension.weight, '0'),
        numberCell(score, '0'),
        numberCell((score * dimension.weight) / 100, '0.00'),
        textCell(entry.supplier.comment, true),
      ])
    }
  }

  return {
    sheet: '评分明细',
    data: rows,
    columns: [
      { width: 20 },
      { width: 22 },
      { width: 16 },
      { width: 10 },
      { width: 8 },
      { width: 10 },
      { width: 48 },
    ],
    stickyRowsCount: 1,
    showGridLines: false,
  }
}

export function buildNotesSheet(requirement: Requirement, exportedAt: Date): ExportSheet {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  const rows: ExportRow[] = [
    [headerCell('项目'), headerCell('说明')],
    [
      textCell('计算公式'),
      textCell('加权总分 = Σ（维度得分 × 维度权重）÷ 100，保留 2 位小数（四舍五入）。'),
    ],
    [
      textCell('维度与权重'),
      textCell(
        dimensions.map((dimension) => `${dimension.name} ${dimension.weight}%`).join('；'),
      ),
    ],
    [
      textCell('并列名次规则'),
      textCell('按加权总分降序；同分并列，后续名次跳号，例如 1、1、3。同分按供应商名称升序。'),
    ],
    [
      textCell('数据来源'),
      textCell('数据仅来自本机浏览器 localStorage，不包含任何服务端数据或第三方上报。'),
    ],
    [
      textCell('导出时间'),
      textCell(formatDateTime(exportedAt.toISOString())),
    ],
    [
      textCell('说明'),
      textCell('本文件由纯前端应用生成；用户输入文本按文本格式写入，避免公式注入。'),
    ],
  ]

  return {
    sheet: '说明',
    data: rows,
    columns: [{ width: 18 }, { width: 80 }],
    stickyRowsCount: 1,
    showGridLines: false,
  }
}

export function buildWorkbook(
  requirement: Requirement,
  exportRole: Role,
  exportedAt: Date = new Date(),
): ExportSheet[] {
  return [
    buildRankingSheet(requirement, exportRole, exportedAt),
    buildDetailSheet(requirement),
    buildNotesSheet(requirement, exportedAt),
  ]
}
