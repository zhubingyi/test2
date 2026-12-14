import type {
  Requirement,
  RequirementFormValues,
  ScoreDraft,
  TemplateFormValues,
} from '../src/types/models'
import type { AppStore } from '../src/stores/app'
import { supplierTotalRaw, totalText } from '../src/domain/scoring'

export function validRequirementForm(
  overrides: Partial<RequirementFormValues> = {},
): RequirementFormValues {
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
    suppliers: [
      {
        id: 'sup-test-1',
        persisted: false,
        name: '测试供应商甲',
        quoteAmount: '100000.00',
        contact: '张工',
        remark: '',
      },
      {
        id: 'sup-test-2',
        persisted: false,
        name: '测试供应商乙',
        quoteAmount: '',
        contact: '',
        remark: '',
      },
    ],
    ...overrides,
  }
}

export function draftsFrom(requirement: Requirement): ScoreDraft[] {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  return requirement.suppliers.map((supplier) => {
    const scores: Record<string, string> = {}
    for (const dimension of dimensions) {
      const score = supplier.scores[dimension.id]
      scores[dimension.id] =
        typeof score === 'number' && Number.isInteger(score) ? String(score) : ''
    }
    return { supplierId: supplier.id, scores, comment: supplier.comment }
  })
}

export function templateFormFrom(store: AppStore, templateId: string): TemplateFormValues {
  const template = store.findTemplate(templateId)!
  const version = store.currentTemplateVersion(template)!
  return {
    name: version.name,
    dimensions: version.dimensions.map((dimension) => ({
      id: dimension.id,
      name: dimension.name,
      weight: String(dimension.weight),
      description: dimension.description ?? '',
    })),
  }
}

export function totalFor(requirement: Requirement, supplierId: string): string {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  const supplier = requirement.suppliers.find((item) => item.id === supplierId)!
  const raw = supplierTotalRaw(supplier, dimensions)
  return raw === null ? '—' : totalText(raw)
}
