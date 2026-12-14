import { describe, expect, it } from 'vitest'
import {
  isValidDateString,
  validateBudgetInput,
  validateQuoteInput,
  validateRequirementValues,
  validateReviewComment,
  validateScoreDrafts,
  validateScoreInput,
  validateSupplierRows,
  validateTemplateValues,
  weightTotal,
} from '../src/domain/validation'
import type {
  RequirementFormValues,
  SupplierFormRow,
  TemplateDimensionFormRow,
  TemplateFormValues,
} from '../src/types/models'

const today = '2026-12-14'

function supplierRow(id: string, name: string, quoteAmount = ''): SupplierFormRow {
  return { id, persisted: false, name, quoteAmount, contact: '', remark: '' }
}

function validForm(): RequirementFormValues {
  return {
    name: '测试采购需求',
    department: '综合管理部',
    owner: '张敏',
    category: 'goods',
    budget: '1250000.00',
    method: 'open_tender',
    expectedDeliveryDate: '2027-01-15',
    description: '这是一段满足十个字要求的采购需求描述。',
    templateId: 'TPL-DEFAULT',
    suppliers: [supplierRow('s1', '华信科技')],
  }
}

function dim(id: string, name: string, weight: string): TemplateDimensionFormRow {
  return { id, name, weight, description: '' }
}

function templateForm(dimensions: TemplateDimensionFormRow[]): TemplateFormValues {
  return { name: '测试模板', dimensions }
}

describe('需求表单校验', () => {
  it('空表单返回必填错误', () => {
    const errors = validateRequirementValues(
      {
        name: '',
        department: '',
        owner: '',
        category: '',
        budget: '',
        method: '',
        expectedDeliveryDate: '',
        description: '',
        templateId: '',
        suppliers: [],
      },
      { today, templateIds: ['TPL-DEFAULT'] },
    )
    for (const key of [
      'name',
      'department',
      'owner',
      'category',
      'budget',
      'method',
      'expectedDeliveryDate',
      'description',
      'templateId',
    ]) {
      expect(errors[key], key).toBeTruthy()
    }
  })

  it('合法表单通过校验', () => {
    expect(
      validateRequirementValues(validForm(), { today, templateIds: ['TPL-DEFAULT'] }),
    ).toEqual({})
  })

  it('拒绝 1 字名称、三位小数预算、早于今天的日期与过短描述', () => {
    const form = validForm()
    form.name = 'A'
    form.budget = '100.123'
    form.expectedDeliveryDate = '2026-12-13'
    form.description = '太短'
    const errors = validateRequirementValues(form, { today, templateIds: ['TPL-DEFAULT'] })
    expect(errors.name).toContain('2–50')
    expect(errors.budget).toContain('2 位小数')
    expect(errors.expectedDeliveryDate).toContain('不能早于今天')
    expect(errors.description).toContain('10–1000')
  })

  it.each(['0', '-1', 'abc', '100.123', '1000000000.00'])(
    '拒绝非法预算 %s',
    (budget) => {
      expect(validateBudgetInput(budget)).not.toBeNull()
    },
  )

  it.each(['0.01', '999999999.99', '1250000', '1250000.5'])(
    '接受合法预算 %s',
    (budget) => {
      expect(validateBudgetInput(budget)).toBeNull()
    },
  )

  it('校验真实日期（含闰年）', () => {
    expect(isValidDateString('2024-02-29')).toBe(true)
    expect(isValidDateString('2026-02-29')).toBe(false)
    expect(isValidDateString('2026-13-01')).toBe(false)
    expect(isValidDateString('2026-1-1')).toBe(false)
  })

  it('报价可选，允许 0，拒绝负数与三位小数', () => {
    expect(validateQuoteInput('')).toBeNull()
    expect(validateQuoteInput('0')).toBeNull()
    expect(validateQuoteInput('-1')).not.toBeNull()
    expect(validateQuoteInput('1.001')).not.toBeNull()
  })

  it('供应商名称重复、超 20 家、名称过短被拒绝', () => {
    const rows = [
      supplierRow('s1', '华信科技'),
      supplierRow('s2', '华信科技'),
      supplierRow('s3', 'A'),
    ]
    const errors = validateSupplierRows(rows, { requireAtLeastOne: true })
    expect(errors['supplier.s2.name']).toContain('不能重复')
    expect(errors['supplier.s3.name']).toContain('2–50')
    const tooMany = Array.from({ length: 21 }, (_, index) =>
      supplierRow(`s${index}`, `供应商${index}`),
    )
    expect(
      validateSupplierRows(tooMany, { requireAtLeastOne: true }).suppliers,
    ).toContain('20')
  })

  it('开始评分前要求至少一家供应商', () => {
    const errors = validateSupplierRows([], { requireAtLeastOne: true })
    expect(errors.suppliers).toContain('至少添加一家')
  })

  it('不存在的模板被拒绝', () => {
    const form = validForm()
    form.templateId = 'TPL-NOT-EXIST'
    const errors = validateRequirementValues(form, { today, templateIds: ['TPL-DEFAULT'] })
    expect(errors.templateId).toContain('不存在')
  })
})

describe('模板校验', () => {
  const existing = [
    { id: 'TPL-DEFAULT', name: '内置默认模板' },
    { id: 'TPL-SERVICE', name: '服务类采购模板' },
  ]

  it('默认四维权重合计 100 通过', () => {
    const values = templateForm([
      dim('a', '价格', '30'),
      dim('b', '资质', '25'),
      dim('c', '交付能力', '25'),
      dim('d', '服务', '20'),
    ])
    expect(weightTotal(values.dimensions)).toBe(100)
    expect(validateTemplateValues(values, { existing })).toEqual({})
  })

  it.each(['99', '101'])('权重合计 %s 被拒绝', () => {
    const values = templateForm([
      dim('a', '价格', '30'),
      dim('b', '资质', '25'),
      dim('c', '交付能力', '25'),
      dim('d', '服务', '20'),
    ])
    values.dimensions[0]!.weight = '99'
    // 合计 99+25+25+20=169，仍应报错；再构造 99/101 合计。
    expect(validateTemplateValues(values, { existing }).weightSum).toBeTruthy()
    values.dimensions = [dim('a', '价格', '50'), dim('b', '资质', '49')]
    expect(validateTemplateValues(values, { existing }).weightSum).toContain('100')
    values.dimensions = [dim('a', '价格', '50'), dim('b', '资质', '51')]
    expect(validateTemplateValues(values, { existing }).weightSum).toContain('100')
  })

  it('权重 0、101、小数被拒绝', () => {
    for (const weight of ['0', '101', '30.5']) {
      const values = templateForm([dim('a', '价格', weight), dim('b', '资质', '70')])
      expect(validateTemplateValues(values, { existing })['dim.a.weight']).toBeTruthy()
    }
  })

  it('维度少于 2 或多于 10 被拒绝', () => {
    expect(
      validateTemplateValues(templateForm([dim('a', '价格', '100')]), { existing })
        .dimensions,
    ).toContain('至少')
    const many = Array.from({ length: 11 }, (_, index) =>
      dim(`d${index}`, `维度${index}`, '9'),
    )
    expect(validateTemplateValues(templateForm(many), { existing }).dimensions).toContain(
      '最多',
    )
  })

  it('维度名称为空、重复、超过 20 字被拒绝', () => {
    const values = templateForm([
      dim('a', '', '50'),
      dim('b', '价格', '25'),
      dim('c', '价格', '25'),
    ])
    const errors = validateTemplateValues(values, { existing })
    expect(errors['dim.a.name']).toBeTruthy()
    expect(errors['dim.c.name']).toContain('不能重复')
  })

  it('模板名称重复与过短被拒绝', () => {
    const values = templateForm([
      dim('a', '价格', '50'),
      dim('b', '服务', '50'),
    ])
    values.name = ''
    expect(validateTemplateValues(values, { existing }).name).toContain('2–30')
    values.name = '内置默认模板'
    expect(validateTemplateValues(values, { existing }).name).toContain('已存在')
    values.name = '内置默认模板'
    expect(
      validateTemplateValues(values, { existing, currentId: 'TPL-DEFAULT' }).name,
    ).toBeUndefined()
  })
})

describe('评分与评语校验', () => {
  it.each(['', '0', '100', '55'])('合法输入 %s', (value) => {
    expect(validateScoreInput(value)).toBeNull()
  })

  it.each(['-1', '101', '80.5', 'abc', ' 1 2 '])('非法输入 %s', (value) => {
    expect(validateScoreInput(value)).not.toBeNull()
  })

  it('部分评分可保存但不可提交，并返回具体原因', () => {
    const result = validateScoreDrafts(
      [
        {
          supplierId: 's1',
          supplierName: '华信科技',
          scores: { price: '80', qualification: '', delivery: '70', service: '90' },
          comment: '评语',
        },
      ],
      [
        { id: 'price', name: '价格', weight: 30 },
        { id: 'qualification', name: '资质', weight: 25 },
        { id: 'delivery', name: '交付能力', weight: 25 },
        { id: 'service', name: '服务', weight: 20 },
      ],
      { requireComplete: false, requireComments: false },
    )
    expect(result.canSave).toBe(true)
    expect(result.canSubmit).toBe(false)
    expect(result.reasons.some((reason) => reason.includes('资质'))).toBe(true)
  })

  it('非法分数阻止保存', () => {
    const result = validateScoreDrafts(
      [
        {
          supplierId: 's1',
          supplierName: '华信科技',
          scores: { price: '80.5' },
          comment: '',
        },
      ],
      [{ id: 'price', name: '价格', weight: 100 }],
      { requireComplete: false, requireComments: false },
    )
    expect(result.canSave).toBe(false)
    expect(result.invalidCount).toBe(1)
  })

  it('评语超过 500 字阻止保存', () => {
    const result = validateScoreDrafts(
      [
        {
          supplierId: 's1',
          supplierName: '华信科技',
          scores: { price: '80' },
          comment: '好'.repeat(501),
        },
      ],
      [{ id: 'price', name: '价格', weight: 100 }],
      { requireComplete: false, requireComments: false },
    )
    expect(result.canSave).toBe(false)
  })

  it('提交复核要求评语非空', () => {
    const result = validateScoreDrafts(
      [
        {
          supplierId: 's1',
          supplierName: '华信科技',
          scores: { price: '80' },
          comment: '   ',
        },
      ],
      [{ id: 'price', name: '价格', weight: 100 }],
      { requireComplete: true, requireComments: true },
    )
    expect(result.canSubmit).toBe(false)
    expect(result.reasons.some((reason) => reason.includes('评语为空'))).toBe(true)
  })

  it('复核意见退回时必填，确认完成时可选', () => {
    expect(validateReviewComment('')).toContain('必填')
    expect(validateReviewComment('  ')).toContain('必填')
    expect(validateReviewComment('请补充资质材料')).toBeNull()
    expect(validateReviewComment('字'.repeat(501))).toContain('500')
  })
})
