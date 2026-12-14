<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type {
  FieldErrors,
  Requirement,
  RequirementFormValues,
  SupplierFormRow,
} from '../types/models'
import {
  CATEGORY_OPTIONS,
  METHOD_OPTIONS,
  categoryLabel,
  methodLabel,
} from '../domain/labels'
import { charLength, todayLocalISO } from '../domain/format'
import { MAX_SUPPLIERS } from '../domain/validation'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import {
  useDiscardSignal,
  useUnsavedChanges,
} from '../composables/useUnsavedChanges'
import { createId } from '../utils/id'
import PermissionDenied from '../components/PermissionDenied.vue'
import ErrorSummary from '../components/ErrorSummary.vue'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

const requirementId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
const isEdit = computed(() => requirementId.value !== '')
const requirement = computed<Requirement | undefined>(() =>
  isEdit.value ? store.findRequirement(requirementId.value) : undefined,
)
const missing = computed(() => isEdit.value && !requirement.value)
const isReviewer = computed(() => store.state.role === 'reviewer')
const isReadonly = computed(
  () => !!requirement.value && requirement.value.status !== 'draft',
)

useDocumentTitle(() =>
  isEdit.value ? '编辑采购需求' : '新建采购需求',
)

const today = todayLocalISO()

function defaultTemplateId(): string {
  return (
    store.state.data.templates.find((template) => template.isDefault)?.id ??
    store.state.data.templates[0]?.id ??
    ''
  )
}

function blankForm(): RequirementFormValues {
  return {
    name: '',
    department: '',
    owner: '',
    category: 'goods',
    budget: '',
    method: 'open_tender',
    expectedDeliveryDate: '',
    description: '',
    templateId: defaultTemplateId(),
    suppliers: [],
  }
}

function fromRequirement(target: Requirement): RequirementFormValues {
  return {
    name: target.name,
    department: target.department,
    owner: target.owner,
    category: target.category,
    budget: target.budget.toFixed(2),
    method: target.method,
    expectedDeliveryDate: target.expectedDeliveryDate,
    description: target.description,
    templateId: target.templateId ?? defaultTemplateId(),
    suppliers: target.suppliers.map((supplier) => ({
      id: supplier.id,
      persisted: true,
      name: supplier.name,
      quoteAmount: supplier.quoteAmount != null ? supplier.quoteAmount.toFixed(2) : '',
      contact: supplier.contact ?? '',
      remark: supplier.remark ?? '',
    })),
  }
}

const form = reactive<RequirementFormValues>(blankForm())

function snapshot(): string {
  return JSON.stringify(form)
}

const initialSnapshot = ref(snapshot())
const saved = ref(false)
const dirty = computed(() => !saved.value && snapshot() !== initialSnapshot.value)

function loadForm(): void {
  const source = requirement.value ? fromRequirement(requirement.value) : blankForm()
  Object.assign(form, source)
  form.suppliers = source.suppliers
  initialSnapshot.value = snapshot()
  saved.value = false
  errors.value = {}
  expandedSuppliers.value = []
}

const errors = ref<FieldErrors>({})
const errorSummary = ref<InstanceType<typeof ErrorSummary> | null>(null)
const busy = ref(false)
const expandedSuppliers = ref<string[]>([])

loadForm()
watch(requirementId, () => loadForm())
useUnsavedChanges(
  () => dirty.value,
  '采购需求表单有未保存的修改，离开后本次输入将丢失。',
)
useDiscardSignal(loadForm)

const templateOptions = computed(() => store.templateOptions())

const supplierCount = computed(() => form.suppliers.length)
const descriptionLength = computed(() => charLength(form.description))

function fieldIdFor(key: string): string {
  if (key === 'suppliers') return 'supplier-add'
  return `field-${key}`
}

function focusFirstError(): void {
  const firstKey = Object.keys(errors.value)[0]
  if (!firstKey) return
  const element = document.getElementById(fieldIdFor(firstKey))
  if (element instanceof HTMLElement) {
    element.focus()
    element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
}

async function applyErrors(nextErrors: FieldErrors): Promise<void> {
  errors.value = nextErrors
  await nextTick()
  focusFirstError()
}

function toggleExpanded(id: string): void {
  expandedSuppliers.value = expandedSuppliers.value.includes(id)
    ? expandedSuppliers.value.filter((item) => item !== id)
    : [...expandedSuppliers.value, id]
}

function addSupplier(): void {
  if (form.suppliers.length >= MAX_SUPPLIERS) {
    pushToast(`最多添加 ${MAX_SUPPLIERS} 家供应商/投标方案`, 'error')
    return
  }
  const row: SupplierFormRow = {
    id: createId('sup'),
    persisted: false,
    name: '',
    quoteAmount: '',
    contact: '',
    remark: '',
  }
  form.suppliers.push(row)
  expandedSuppliers.value = [...expandedSuppliers.value, row.id]
  nextTick(() => {
    document.getElementById(`field-supplier.${row.id}.name`)?.focus()
  })
}

async function removeSupplier(index: number): Promise<void> {
  const row = form.suppliers[index]
  if (!row) return
  if (row.persisted) {
    const confirmed = await confirmAction({
      title: '删除供应商/投标方案？',
      message: `将从本需求中移除“${row.name || '未命名供应商'}”。`,
      detail: '保存草稿后该供应商及其评分（草稿阶段通常为空）将被删除。',
      confirmText: '删除供应商',
      danger: true,
    })
    if (!confirmed) return
  }
  form.suppliers.splice(index, 1)
  expandedSuppliers.value = expandedSuppliers.value.filter((id) => id !== row.id)
  for (const key of Object.keys(errors.value)) {
    if (key.startsWith(`supplier.${row.id}.`)) delete errors.value[key]
  }
}

function moveSupplier(index: number, direction: -1 | 1): void {
  const target = index + direction
  if (target < 0 || target >= form.suppliers.length) return
  const [row] = form.suppliers.splice(index, 1)
  if (row) form.suppliers.splice(target, 0, row)
}

async function save(): Promise<void> {
  if (busy.value) return
  const nextErrors = store.validateRequirementForm(form)
  if (Object.keys(nextErrors).length > 0) {
    await applyErrors(nextErrors)
    pushToast('请修正表单中的错误后再保存', 'error')
    return
  }
  busy.value = true
  try {
    const result = isEdit.value
      ? store.updateRequirement(requirementId.value, form)
      : store.createRequirement(form)
    if (!result.ok) {
      if (result.fieldErrors) await applyErrors(result.fieldErrors)
      pushToast(result.message, 'error')
      return
    }
    saved.value = true
    initialSnapshot.value = snapshot()
    notifyStored('已保存采购需求', result.persisted)
    await router.replace(`/requirements/${result.value.id}`)
  } finally {
    busy.value = false
  }
}

async function cancel(): Promise<void> {
  if (dirty.value) {
    const confirmed = await confirmAction({
      title: '放弃未保存的修改？',
      message: '当前表单有未保存的修改，离开后本次输入将丢失。',
      confirmText: '放弃修改',
      cancelText: '继续编辑',
      danger: true,
    })
    if (!confirmed) return
    saved.value = true
  }
  if (isEdit.value) {
    await router.push(`/requirements/${requirementId.value}`)
  } else {
    await router.push('/requirements')
  }
}

function switchToBuyer(): void {
  store.setRole('buyer')
  pushToast('已切换为采购专员', 'info')
}
</script>

<template>
  <PermissionDenied
    v-if="isReviewer"
    title="无权限编辑采购需求"
    reason="审核人只能查看需求与评分结果，不能新建或编辑采购需求。"
  >
    <button type="button" class="btn btn--primary" @click="switchToBuyer">
      切换为采购专员
    </button>
    <RouterLink class="btn btn--ghost" to="/requirements">返回需求列表</RouterLink>
  </PermissionDenied>

  <section v-else-if="missing" class="panel empty-state">
    <h1 tabindex="-1">需求不存在或已删除</h1>
    <p>找不到对应的采购需求，可能已被删除或链接有误。</p>
    <RouterLink class="btn btn--primary" to="/requirements">返回需求列表</RouterLink>
  </section>

  <section v-else-if="isReadonly && requirement" class="panel permission-denied">
    <h1 tabindex="-1">该需求当前不可编辑</h1>
    <p>
      “{{ requirement.name }}”的状态为
      <strong>{{ requirement.status === 'scoring' ? '评分中' : requirement.status === 'pending_review' ? '待复核' : '已完成' }}</strong>。
      只有草稿状态可以修改基本信息与供应商名单。
    </p>
    <div class="permission-denied__actions">
      <RouterLink class="btn btn--primary" :to="`/requirements/${requirement.id}`">
        查看需求详情
      </RouterLink>
      <RouterLink class="btn btn--ghost" to="/requirements">返回需求列表</RouterLink>
    </div>
  </section>

  <div v-else class="page form-page">
    <header class="page-header">
      <div>
        <h1 tabindex="-1">{{ isEdit ? '编辑采购需求' : '新建采购需求' }}</h1>
        <p class="page-header__subtitle">
          带“必填”标识的字段必须填写。保存后状态为草稿，可随时继续编辑或开始评分。
        </p>
      </div>
      <RouterLink class="btn btn--ghost" to="/requirements">返回列表</RouterLink>
    </header>

    <form class="panel form" novalidate @submit.prevent="save">
      <ErrorSummary ref="errorSummary" :errors="errors" :field-id-for="fieldIdFor" />

      <fieldset class="form-section">
        <legend>基本信息</legend>
        <div class="form-grid">
          <div class="field">
            <label for="field-name">需求名称 <span class="required">（必填）</span></label>
            <input
              id="field-name"
              v-model="form.name"
              type="text"
              maxlength="50"
              autocomplete="off"
              :aria-invalid="Boolean(errors.name)"
              :aria-describedby="errors.name ? 'error-name' : undefined"
            />
            <p v-if="errors.name" id="error-name" class="field-error">{{ errors.name }}</p>
          </div>
          <div class="field">
            <label for="field-code">需求编号</label>
            <input
              id="field-code"
              :value="requirement?.code ?? '保存后自动生成（PR-YYYYMMDD-NNN）'"
              type="text"
              readonly
              class="readonly-input"
            />
          </div>
          <div class="field">
            <label for="field-department">采购部门 <span class="required">（必填）</span></label>
            <input
              id="field-department"
              v-model="form.department"
              type="text"
              maxlength="30"
              :aria-invalid="Boolean(errors.department)"
              :aria-describedby="errors.department ? 'error-department' : undefined"
            />
            <p v-if="errors.department" id="error-department" class="field-error">
              {{ errors.department }}
            </p>
          </div>
          <div class="field">
            <label for="field-owner">负责人 <span class="required">（必填）</span></label>
            <input
              id="field-owner"
              v-model="form.owner"
              type="text"
              maxlength="20"
              :aria-invalid="Boolean(errors.owner)"
              :aria-describedby="errors.owner ? 'error-owner' : undefined"
            />
            <p v-if="errors.owner" id="error-owner" class="field-error">{{ errors.owner }}</p>
          </div>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>采购信息</legend>
        <div class="form-grid">
          <div class="field">
            <label for="field-category">采购类别 <span class="required">（必填）</span></label>
            <select
              id="field-category"
              v-model="form.category"
              :aria-invalid="Boolean(errors.category)"
              :aria-describedby="errors.category ? 'error-category' : undefined"
            >
              <option value="">请选择</option>
              <option v-for="[value, label] in CATEGORY_OPTIONS" :key="value" :value="value">
                {{ label }}
              </option>
            </select>
            <p v-if="errors.category" id="error-category" class="field-error">
              {{ errors.category }}
            </p>
          </div>
          <div class="field">
            <label for="field-budget">预算金额（元） <span class="required">（必填）</span></label>
            <input
              id="field-budget"
              v-model="form.budget"
              type="text"
              inputmode="decimal"
              maxlength="12"
              autocomplete="off"
              placeholder="例如 1250000.00"
              :aria-invalid="Boolean(errors.budget)"
              :aria-describedby="errors.budget ? 'error-budget' : 'hint-budget'"
            />
            <p id="hint-budget" class="field-hint">大于 0，最多 2 位小数。</p>
            <p v-if="errors.budget" id="error-budget" class="field-error">{{ errors.budget }}</p>
          </div>
          <div class="field">
            <label for="field-method">采购方式 <span class="required">（必填）</span></label>
            <select
              id="field-method"
              v-model="form.method"
              :aria-invalid="Boolean(errors.method)"
              :aria-describedby="errors.method ? 'error-method' : undefined"
            >
              <option value="">请选择</option>
              <option v-for="[value, label] in METHOD_OPTIONS" :key="value" :value="value">
                {{ label }}
              </option>
            </select>
            <p v-if="errors.method" id="error-method" class="field-error">{{ errors.method }}</p>
          </div>
          <div class="field">
            <label for="field-expectedDeliveryDate">
              期望交付日期 <span class="required">（必填）</span>
            </label>
            <input
              id="field-expectedDeliveryDate"
              v-model="form.expectedDeliveryDate"
              type="date"
              :min="today"
              :aria-invalid="Boolean(errors.expectedDeliveryDate)"
              :aria-describedby="errors.expectedDeliveryDate ? 'error-expectedDeliveryDate' : 'hint-date'"
            />
            <p id="hint-date" class="field-hint">不得早于今天（{{ today }}）。</p>
            <p v-if="errors.expectedDeliveryDate" id="error-expectedDeliveryDate" class="field-error">
              {{ errors.expectedDeliveryDate }}
            </p>
          </div>
          <div class="field form-grid__wide">
            <label for="field-templateId">评分模板 <span class="required">（必填）</span></label>
            <select
              id="field-templateId"
              v-model="form.templateId"
              :aria-invalid="Boolean(errors.templateId)"
              :aria-describedby="errors.templateId ? 'error-templateId' : 'hint-template'"
            >
              <option value="">请选择评分模板</option>
              <option v-for="template in templateOptions" :key="template.id" :value="template.id">
                {{ template.name }}（v{{ template.version }}）
              </option>
            </select>
            <p id="hint-template" class="field-hint">
              开始评分时会把当前模板版本固化为快照，之后模板修改不影响本需求。
            </p>
            <p v-if="errors.templateId" id="error-templateId" class="field-error">
              {{ errors.templateId }}
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>需求描述</legend>
        <div class="field">
          <label for="field-description">需求描述 <span class="required">（必填）</span></label>
          <textarea
            id="field-description"
            v-model="form.description"
            rows="5"
            maxlength="1000"
            :aria-invalid="Boolean(errors.description)"
            :aria-describedby="errors.description ? 'error-description' : 'hint-description'"
          ></textarea>
          <p id="hint-description" class="field-hint">
            10–1000 字。当前 {{ descriptionLength }} 字。
          </p>
          <p v-if="errors.description" id="error-description" class="field-error">
            {{ errors.description }}
          </p>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>供应商 / 投标方案</legend>
        <p class="field-hint">
          开始评分前至少需要 1 家，最多 {{ MAX_SUPPLIERS }} 家；名称在需求内唯一。
          保存草稿后可再补充。
        </p>
        <p v-if="errors.suppliers" id="error-suppliers" class="field-error">
          {{ errors.suppliers }}
        </p>

        <div v-if="form.suppliers.length === 0" class="inline-empty">
          尚未添加供应商。点击下方“添加供应商”开始。
        </div>

        <div
          v-for="(row, index) in form.suppliers"
          :key="row.id"
          class="supplier-editor"
        >
          <div class="supplier-editor__main">
            <span class="supplier-editor__index" aria-hidden="true">{{ index + 1 }}</span>
            <div class="field supplier-editor__name">
              <label :for="`field-supplier.${row.id}.name`">
                供应商/投标方案名称 <span class="required">（必填）</span>
              </label>
              <input
                :id="`field-supplier.${row.id}.name`"
                v-model="row.name"
                type="text"
                maxlength="50"
                :aria-invalid="Boolean(errors[`supplier.${row.id}.name`])"
                :aria-describedby="errors[`supplier.${row.id}.name`] ? `error-supplier.${row.id}.name` : undefined"
              />
              <p
                v-if="errors[`supplier.${row.id}.name`]"
                :id="`error-supplier.${row.id}.name`"
                class="field-error"
              >
                {{ errors[`supplier.${row.id}.name`] }}
              </p>
            </div>
            <div class="supplier-editor__buttons">
              <button
                type="button"
                class="btn btn--ghost btn--small"
                :aria-expanded="expandedSuppliers.includes(row.id)"
                :aria-controls="`supplier-details-${row.id}`"
                @click="toggleExpanded(row.id)"
              >
                {{ expandedSuppliers.includes(row.id) ? '收起' : '展开报价等信息' }}
              </button>
              <button
                type="button"
                class="btn btn--ghost btn--small"
                :disabled="index === 0"
                :aria-label="`上移第 ${index + 1} 个供应商`"
                @click="moveSupplier(index, -1)"
              >
                上移
              </button>
              <button
                type="button"
                class="btn btn--ghost btn--small"
                :disabled="index === form.suppliers.length - 1"
                :aria-label="`下移第 ${index + 1} 个供应商`"
                @click="moveSupplier(index, 1)"
              >
                下移
              </button>
              <button
                type="button"
                class="btn btn--danger btn--small"
                @click="removeSupplier(index)"
              >
                删除
              </button>
            </div>
          </div>
          <div
            v-if="expandedSuppliers.includes(row.id)"
            :id="`supplier-details-${row.id}`"
            class="supplier-editor__details form-grid"
          >
            <div class="field">
              <label :for="`field-supplier.${row.id}.quoteAmount`">报价（元，可选）</label>
              <input
                :id="`field-supplier.${row.id}.quoteAmount`"
                v-model="row.quoteAmount"
                type="text"
                inputmode="decimal"
                maxlength="12"
                placeholder="例如 310000.00"
                :aria-invalid="Boolean(errors[`supplier.${row.id}.quoteAmount`])"
                :aria-describedby="errors[`supplier.${row.id}.quoteAmount`] ? `error-supplier.${row.id}.quoteAmount` : undefined"
              />
              <p
                v-if="errors[`supplier.${row.id}.quoteAmount`]"
                :id="`error-supplier.${row.id}.quoteAmount`"
                class="field-error"
              >
                {{ errors[`supplier.${row.id}.quoteAmount`] }}
              </p>
            </div>
            <div class="field">
              <label :for="`field-supplier.${row.id}.contact`">联系人（可选）</label>
              <input
                :id="`field-supplier.${row.id}.contact`"
                v-model="row.contact"
                type="text"
                maxlength="30"
                :aria-invalid="Boolean(errors[`supplier.${row.id}.contact`])"
                :aria-describedby="errors[`supplier.${row.id}.contact`] ? `error-supplier.${row.id}.contact` : undefined"
              />
              <p
                v-if="errors[`supplier.${row.id}.contact`]"
                :id="`error-supplier.${row.id}.contact`"
                class="field-error"
              >
                {{ errors[`supplier.${row.id}.contact`] }}
              </p>
            </div>
            <div class="field form-grid__wide">
              <label :for="`field-supplier.${row.id}.remark`">备注（可选）</label>
              <textarea
                :id="`field-supplier.${row.id}.remark`"
                v-model="row.remark"
                rows="2"
                maxlength="200"
                :aria-invalid="Boolean(errors[`supplier.${row.id}.remark`])"
                :aria-describedby="errors[`supplier.${row.id}.remark`] ? `error-supplier.${row.id}.remark` : undefined"
              ></textarea>
              <p
                v-if="errors[`supplier.${row.id}.remark`]"
                :id="`error-supplier.${row.id}.remark`"
                class="field-error"
              >
                {{ errors[`supplier.${row.id}.remark`] }}
              </p>
            </div>
          </div>
        </div>

        <button
          id="supplier-add"
          type="button"
          class="btn btn--ghost"
          :disabled="form.suppliers.length >= MAX_SUPPLIERS"
          :aria-describedby="errors.suppliers ? 'error-suppliers' : undefined"
          @click="addSupplier"
        >
          添加供应商
        </button>
        <p class="field-hint">已添加 {{ supplierCount }} 家。</p>
      </fieldset>

      <div class="form-actions">
        <button type="submit" class="btn btn--primary" :disabled="busy">
          {{ busy ? '保存中…' : '保存草稿' }}
        </button>
        <button type="button" class="btn btn--ghost" :disabled="busy" @click="cancel">
          取消
        </button>
        <p class="form-actions__hint">
          保存后进入详情页；当前模板：
          {{ templateOptions.find((item) => item.id === form.templateId)?.name ?? '未选择' }}
        </p>
      </div>
    </form>

    <p v-if="requirement" class="page-note">
      当前需求：{{ requirement.code }} · {{ categoryLabel(requirement.category) }} ·
      {{ methodLabel(requirement.method) }}
    </p>
  </div>
</template>
