// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import writeExcelFile from 'write-excel-file/node'
import { readSheet } from 'read-excel-file/node'
import type { Requirement } from '../src/types/models'
import {
  buildDetailSheet,
  buildFileName,
  buildWorkbook,
  exportBlockedReason,
} from '../src/export/workbook'
import { createSeedData } from '../src/data/seed'

const exportedAt = new Date(2026, 11, 14, 10, 30)

function completedRequirement(): Requirement {
  return JSON.parse(
    JSON.stringify(
      createSeedData().requirements.find((item) => item.code === 'PR-20261201-001')!,
    ),
  ) as Requirement
}

describe('Excel 工作簿结构', () => {
  it('AC-20：包含排名汇总、评分明细、说明三个工作表', () => {
    const sheets = buildWorkbook(completedRequirement(), 'buyer', exportedAt)
    expect(sheets.map((sheet) => sheet.sheet)).toEqual(['排名汇总', '评分明细', '说明'])
  })

  it('排名汇总表头含维度与权重，数据按名次排列', () => {
    const requirement = completedRequirement()
    const sheet = buildWorkbook(requirement, 'buyer', exportedAt)[0]!
    const header = sheet.data.find(
      (row) => row[0] && typeof row[0] === 'object' && row[0].value === '排名',
    )!
    expect(header.map((cell) => (cell && typeof cell === 'object' ? cell.value : cell))).toEqual([
      '排名',
      '供应商/投标方案',
      '价格（30%）',
      '资质（25%）',
      '交付能力（25%）',
      '服务（20%）',
      '加权总分',
      '总体评语',
      '复核意见',
    ])
    const firstData = sheet.data.find(
      (row) => row[0] && typeof row[0] === 'object' && row[0].value === 1,
    )!
    expect(firstData[1]).toMatchObject({ value: '华信科技' })
    expect(firstData[2 + 4]).toMatchObject({ value: 88.4, format: '0.00' })
  })

  it('评分明细行数 = 供应商 × 维度 + 表头', () => {
    const requirement = completedRequirement()
    const sheet = buildDetailSheet(requirement)
    expect(sheet.data).toHaveLength(1 + 3 * 4)
    expect(sheet.sheet).toBe('评分明细')
  })

  it('导出文件名符合约定并清洗非法字符', () => {
    const requirement = completedRequirement()
    expect(buildFileName(requirement, exportedAt)).toBe(
      '采购评分表_PR-20261201-001_20261214.xlsx',
    )
    requirement.code = 'PR/2026:01*001'
    expect(buildFileName(requirement, exportedAt)).toBe(
      '采购评分表_PR_2026_01_001_20261214.xlsx',
    )
  })

  it('非已完成、未完成评分、空评语均被导出前校验拦截', () => {
    const requirement = completedRequirement()
    requirement.status = 'pending_review'
    expect(exportBlockedReason(requirement)).toBe('完成复核后才能导出 Excel')

    requirement.status = 'completed'
    requirement.suppliers[0]!.scores['dim-price'] = undefined as unknown as number
    // 删除 key 以模拟未评分。
    delete requirement.suppliers[0]!.scores['dim-price']
    expect(exportBlockedReason(requirement)).toContain('尚未完成')

    const blank = completedRequirement()
    blank.suppliers[0]!.comment = '   '
    expect(exportBlockedReason(blank)).toContain('评语为空')
  })

  it('导出不改变需求数据', () => {
    const requirement = completedRequirement()
    const before = JSON.stringify(requirement)
    buildWorkbook(requirement, 'reviewer', exportedAt)
    expect(JSON.stringify(requirement)).toBe(before)
  })
})

describe('实际生成 OOXML 文件并回读', () => {
  it('生成合法 xlsx，中文与总分可回读，用户文本不生成公式', async () => {
    const requirement = completedRequirement()
    requirement.suppliers[0]!.name = '=SUM(A1:A2)'
    requirement.suppliers[0]!.comment = '+1+1'
    requirement.reviewComment = '-2+3'
    const sheets = buildWorkbook(requirement, 'reviewer', exportedAt)
    const buffer = await (
      writeExcelFile as unknown as (data: unknown) => { toArrayBuffer: () => Promise<ArrayBuffer> }
    )(sheets).toArrayBuffer()
    const bytes = new Uint8Array(buffer)

    const files = unzipSync(bytes)
    expect(files['[Content_Types].xml']).toBeTruthy()
    expect(files['xl/workbook.xml']).toBeTruthy()
    expect(files['xl/worksheets/sheet1.xml']).toBeTruthy()
    expect(files['xl/worksheets/sheet2.xml']).toBeTruthy()
    expect(files['xl/worksheets/sheet3.xml']).toBeTruthy()

    const workbookXml = strFromU8(files['xl/workbook.xml']!)
    expect(workbookXml).toContain('排名汇总')
    expect(workbookXml).toContain('评分明细')
    expect(workbookXml).toContain('说明')

    const sheet1 = strFromU8(files['xl/worksheets/sheet1.xml']!)
    const sheet2 = strFromU8(files['xl/worksheets/sheet2.xml']!)
    expect(sheet1).not.toContain('<f>')
    expect(sheet2).not.toContain('<f>')
    const strings = files['xl/sharedStrings.xml']
      ? strFromU8(files['xl/sharedStrings.xml']!)
      : ''
    expect(strings).toContain('=SUM(A1:A2)')
    expect(strings).toContain('+1+1')

    const rows = await readSheet(bytes, '排名汇总')
    const headerIndex = rows.findIndex((row) => row[0] === '排名')
    expect(headerIndex).toBeGreaterThan(-1)
    expect(rows[headerIndex]![2]).toBe('价格（30%）')
    const totalIndex = 2 + 4
    const huaxin = rows.find((row) => row[1] === '=SUM(A1:A2)')!
    expect(huaxin[totalIndex]).toBe(88.4)
  })
})
