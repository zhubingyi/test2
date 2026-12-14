import type {
  AppData,
  Requirement,
  Supplier,
  Template,
  TemplateDimension,
} from '../types/models'

const DEFAULT_DIMENSIONS: TemplateDimension[] = [
  {
    id: 'dim-price',
    name: '价格',
    weight: 30,
    description: '报价合理性、价格竞争力与付款条件。',
  },
  {
    id: 'dim-qualification',
    name: '资质',
    weight: 25,
    description: '营业执照、行业资质、类似项目业绩与信誉。',
  },
  {
    id: 'dim-delivery',
    name: '交付能力',
    weight: 25,
    description: '交付周期、产能保障、实施计划与风险控制。',
  },
  {
    id: 'dim-service',
    name: '服务',
    weight: 20,
    description: '售后响应、服务承诺、培训与长期支持能力。',
  },
]

const SERVICE_DIMENSIONS: TemplateDimension[] = [
  {
    id: 'dim-tech',
    name: '技术方案',
    weight: 40,
    description: '方案完整性、技术先进性与可实施性。',
  },
  {
    id: 'dim-price-svc',
    name: '价格',
    weight: 30,
    description: '报价合理性与费用构成透明度。',
  },
  {
    id: 'dim-response',
    name: '服务响应',
    weight: 20,
    description: '响应时效、服务团队与应急机制。',
  },
  {
    id: 'dim-performance',
    name: '履约能力',
    weight: 10,
    description: '同类项目经验、履约保障与验收配合。',
  },
]

const CREATED = '2026-12-01T00:00:00.000Z'
const TEMPLATE_UPDATED = '2026-12-01T00:00:00.000Z'
const SEEDED_AT = '2026-12-14T00:30:00.000Z'

function supplier(
  id: string,
  name: string,
  scores: Record<string, number>,
  comment: string,
  extra: Partial<Supplier> = {},
): Supplier {
  return {
    id,
    name,
    scores: { ...scores },
    comment,
    ...extra,
  }
}

function snapshot(
  templateId: string,
  name: string,
  version: number,
  dimensions: TemplateDimension[],
): Requirement['templateSnapshot'] {
  return {
    templateId,
    name,
    version,
    dimensions: dimensions.map((dimension) => ({ ...dimension })),
  }
}

export function createSeedData(): AppData {
  const templates: Template[] = [
    {
      id: 'TPL-DEFAULT',
      isDefault: true,
      currentVersion: 1,
      versions: [
        {
          version: 1,
          name: '内置默认模板',
          dimensions: DEFAULT_DIMENSIONS.map((dimension) => ({ ...dimension })),
          createdAt: CREATED,
        },
      ],
      createdAt: CREATED,
      updatedAt: TEMPLATE_UPDATED,
    },
    {
      id: 'TPL-SERVICE',
      isDefault: false,
      currentVersion: 1,
      versions: [
        {
          version: 1,
          name: '服务类采购模板',
          dimensions: SERVICE_DIMENSIONS.map((dimension) => ({ ...dimension })),
          createdAt: CREATED,
          },
      ],
      createdAt: CREATED,
      updatedAt: TEMPLATE_UPDATED,
    },
  ]

  const completedSuppliers: Supplier[] = [
    supplier(
      'sup-huaxin',
      '华信科技',
      {
        'dim-price': 85,
        'dim-qualification': 90,
        'dim-delivery': 88,
        'dim-service': 92,
      },
      '整体方案完整，价格略高，但交付计划与服务承诺较好，同意作为第一候选。',
      { quoteAmount: 1_268_000, contact: '王经理', remark: '提供三年质保与驻场支持' },
    ),
    supplier(
      'sup-zhihui',
      '智汇办公',
      {
        'dim-price': 78,
        'dim-qualification': 95,
        'dim-delivery': 90,
        'dim-service': 90,
      },
      '资质与交付能力突出，报价具备竞争力，综合表现稳定。',
      { quoteAmount: 1_196_000, contact: '李经理', remark: '同类项目案例 12 个' },
    ),
    supplier(
      'sup-lianchuang',
      '联创数码',
      {
        'dim-price': 92,
        'dim-qualification': 80,
        'dim-delivery': 85,
        'dim-service': 86,
      },
      '价格最优，资质材料基本齐全，交付方案需进一步细化。',
      { quoteAmount: 1_135_000, contact: '赵经理', remark: '可提供加急交付选项' },
    ),
  ]

  const pendingSuppliers: Supplier[] = [
    supplier(
      'sup-yunqi',
      '云启科技',
      {
        'dim-tech': 88,
        'dim-price-svc': 85,
        'dim-response': 90,
        'dim-performance': 92,
      },
      '技术方案成熟，服务响应机制清晰，建议重点关注年度费用波动条款。',
      { quoteAmount: 860_000, contact: '陈经理' },
    ),
    supplier(
      'sup-shuzhi',
      '数智云服',
      {
        'dim-tech': 82,
        'dim-price-svc': 90,
        'dim-response': 86,
        'dim-performance': 88,
      },
      '报价有优势，技术方案基本满足要求，需补充容灾演练说明。',
      { quoteAmount: 798_000, contact: '周经理' },
    ),
  ]

  const scoringSuppliers: Supplier[] = [
    supplier(
      'sup-lvyuan',
      '绿源园林',
      {
        'dim-tech': 90,
        'dim-price-svc': 85,
        'dim-response': 88,
        'dim-performance': 86,
      },
      '养护方案细致，人员配置合理，报价在预算范围内。',
      { quoteAmount: 420_000, contact: '孙经理' },
    ),
    supplier(
      'sup-qinghe',
      '青禾生态',
      {
        'dim-tech': 80,
        'dim-price-svc': 88,
        'dim-performance': 85,
      },
      '价格与履约能力尚可，服务响应方案待补充。',
      { quoteAmount: 392_000, contact: '吴经理' },
    ),
  ]

  const requirements: Requirement[] = [
    {
      id: 'req-20261201-001',
      code: 'PR-20261201-001',
      name: '办公电脑及外设采购',
      category: 'goods',
      department: '综合管理部',
      owner: '张敏',
      budget: 1_350_000,
      method: 'open_tender',
      expectedDeliveryDate: '2026-12-20',
      description:
        '为总部及分支机构采购办公电脑、显示器与外设，要求统一品牌、三年上门质保，并分两批交付。',
      status: 'completed',
      templateId: 'TPL-DEFAULT',
      templateSnapshot: snapshot('TPL-DEFAULT', '内置默认模板', 1, DEFAULT_DIMENSIONS),
      suppliers: completedSuppliers,
      createdAt: '2026-12-01T01:00:00.000Z',
      updatedAt: '2026-12-08T03:30:00.000Z',
      submittedAt: '2026-12-06T02:30:00.000Z',
      reviewedBy: 'reviewer',
      reviewedAt: '2026-12-08T03:30:00.000Z',
      reviewComment: '评分依据完整，价格与资质核验无误，同意确认评审结果。',
    },
    {
      id: 'req-20261205-001',
      code: 'PR-20261205-001',
      name: '年度云服务续费',
      category: 'services',
      department: '信息技术部',
      owner: '李强',
      budget: 920_000,
      method: 'competitive_talk',
      expectedDeliveryDate: '2027-01-15',
      description:
        '续订生产与测试环境云资源，包含计算、存储、数据库与安全服务，要求提供迁移支持与年度健康检查。',
      status: 'pending_review',
      templateId: 'TPL-SERVICE',
      templateSnapshot: snapshot('TPL-SERVICE', '服务类采购模板', 1, SERVICE_DIMENSIONS),
      suppliers: pendingSuppliers,
      createdAt: '2026-12-05T02:00:00.000Z',
      updatedAt: '2026-12-12T06:00:00.000Z',
      submittedAt: '2026-12-12T06:00:00.000Z',
    },
    {
      id: 'req-20261210-001',
      code: 'PR-20261210-001',
      name: '园区绿植养护服务',
      category: 'services',
      department: '行政管理部',
      owner: '王芳',
      budget: 450_000,
      method: 'inquiry',
      expectedDeliveryDate: '2027-02-01',
      description:
        '园区室内外绿植租摆与全年养护，包含浇水、施肥、病虫害防治与节日景观布置，按月考核结算。',
      status: 'scoring',
      templateId: 'TPL-SERVICE',
      templateSnapshot: snapshot('TPL-SERVICE', '服务类采购模板', 1, SERVICE_DIMENSIONS),
      suppliers: scoringSuppliers,
      createdAt: '2026-12-10T01:30:00.000Z',
      updatedAt: '2026-12-13T08:00:00.000Z',
    },
    {
      id: 'req-20261212-001',
      code: 'PR-20261212-001',
      name: '实验室耗材框架采购',
      category: 'goods',
      department: '研发中心',
      owner: '陈晨',
      budget: 360_000,
      method: 'invited_tender',
      expectedDeliveryDate: '2027-03-15',
      description:
        '采购常用实验室耗材并签订一年框架协议，要求分批下单、48 小时内到货，并提供批次质检报告。',
      status: 'draft',
      templateId: 'TPL-DEFAULT',
      suppliers: [
        supplier('sup-huada', '华大试剂', {}, '', {
          quoteAmount: 310_000,
          contact: '张工',
          remark: '框架协议条款待确认',
        }),
      ],
      createdAt: '2026-12-12T02:00:00.000Z',
      updatedAt: '2026-12-12T02:00:00.000Z',
    },
    {
      id: 'req-20261214-001',
      code: 'PR-20261214-001',
      name: '员工体检服务',
      category: 'services',
      department: '人力资源部',
      owner: '刘洋',
      budget: 180_000,
      method: 'single_source',
      expectedDeliveryDate: '2027-04-30',
      description:
        '为全体在职员工提供年度健康体检服务，包含基础套餐、专项检查与报告解读，需支持异地预约。',
      status: 'draft',
      templateId: 'TPL-SERVICE',
      suppliers: [],
      createdAt: '2026-12-14T01:00:00.000Z',
      updatedAt: '2026-12-14T01:00:00.000Z',
    },
  ]

  return {
    schemaVersion: 1,
    templates,
    requirements,
    counters: {
      '20261201': 1,
      '20261205': 1,
      '20261210': 1,
      '20261212': 1,
      '20261214': 1,
    },
    seededAt: SEEDED_AT,
    lastUpdatedAt: SEEDED_AT,
  }
}
