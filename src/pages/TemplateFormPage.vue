<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type {
  FieldErrors,
  TemplateDimensionFormRow,
  TemplateFormValues,
} from '../types/models'
import { formatDateTime } from '../domain/format'
import {
  MAX_DIMENSIONS,
  MIN_DIMENSIONS,
  validateTemplateValues,
  weightTotal,
} from '../domain/validation'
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

const templateId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
const editing = computed(() => templateId.value !== '')
const template = computed(() =>
  editing.value ? store.findTemplate(templateId.value) : undefined,
)
const copyFromId = computed(() =>
  typeof route.query.copyFrom === 'string' ? route.query.copyFrom : '',
)
const copySource = computed(() =>
  copyFromId.value ? store.findTemplate(copyFromId.value) : undefined,
)
const isReviewer = computed(() => store.state.role === 'reviewer')
const missing = computed(() => editing.value && !template.value)

useDocumentTitle(() =>
  editing.value ? '编辑评分模板' : '新建评分模板',
)

function dimensionRowsFrom(templateIdToUse?: string): TemplateDimensionFormRow[] {
  const source = templateIdToUse ? store.findTemplate(templateIdToUse) : undefined
  const fallback = store.state.data.templates.find((item) => item.isDefault)
  const target = source ?? fallback
  const version = target ? store.currentTemplateVersion(target) : undefined
  return (version?.dimensions ?? []).map((dimension) => ({
    id: createId('dim'),
    name: dimension.name,
    weight: String(dimension.weight),
    description: dimension.description ?? '',
  }))
}

function initialValues(): TemplateFormValues {
  if (editing.value) {
    const target = template.value
    const version = target ? store.currentTemplateVersion(target) : undefined
    return {
      name: version?.name ?? '',
      dimensions: (version?.dimensions ?? []).map((dimension) => ({
        id: dimension.id,
        name: dimension.name,
        weight: String(dimension.weight),
        description: dimension.description ?? '',
      })),
    }
  }
  if (copySource.value) {
    const version = store.currentTemplateVersion(copySource.value)
    return {
      name: `${version?.name ?? '模板'} 副本`,
      dimensions: (version?.dimensions ?? []).map((dimension) => ({
        id: createId('dim'),
        name: dimension.name,
        weight: String(dimension.weight),
        description: dimension.description ?? '',
      })),
    }
  }
  return {
    name: '',
    dimensions: dimensionRowsFrom(store.state.data.templates.find((item) => item.isDefault)?.id),
  }
}

const form = reactive<TemplateFormValues>(initialValues())
const saved = ref(false)
const originalSnapshot = ref(JSON.stringify(form))
const errors = ref<FieldErrors>({})
const errorSummary = ref<InstanceType<typeof ErrorSummary> | null>(null)
const busy = ref(false)

const dirty = computed(() => !saved.value && JSON.stringify(form) !== originalSnapshot.value)
useUnsavedChanges(
  () => dirty.value,
  '模板配置有未保存的修改，离开后本次输入将丢失。',
)

function reload(): void {
  const next = initialValues()
  form.name = next.name
  form.dimensions = next.dimensions
  originalSnapshot.value = JSON.stringify(form)
  saved.value = false
  errors.value = {}
}

useDiscardSignal(reload)
watch([templateId, copyFromId], () => reload())

const totalWeight = computed(() => weightTotal(form.dimensions))
const weightIsValid = computed(() => totalWeight.value === 100)

const existingTemplates = computed(() =>
  store.state.data.templates.map((item) => ({
    id: item.id,
    name: store.templateDisplayName(item),
  })),
)

function fieldIdFor(key: string): string {
  if (key === 'dimensions') return 'dimension-add'
  if (key === 'weightSum') return 'weight-summary'
  return `field-${key}`
}

function focusFirstError(nextErrors: FieldErrors): void {
  nextTick(() => {
    const firstKey = Object.keys(nextErrors)[0]
    if (!firstKey) return
    const element = document.getElementById(fieldIdFor(firstKey))
    if (element instanceof HTMLElement) {
      element.focus()
      element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  })
}

function addDimension(): void {
  if (form.dimensions.length >= MAX_DIMENSIONS) {
    pushToast(`最多允许 ${MAX_DIMENSIONS} 个维度`, 'error')
    return
  }
  const row: TemplateDimensionFormRow = {
    id: createId('dim'),
    name: '',
    weight: '',
    description: '',
  }
  form.dimensions.push(row)
  nextTick(() => {
    document.getElementById(`field-dim.${row.id}.name`)?.focus()
  })
}

async function removeDimension(index: number): Promise<void> {
  if (form.dimensions.length <= MIN_DIMENSIONS) {
    pushToast(`至少需要 ${MIN_DIMENSIONS} 个维度`, 'error')
    return
  }
  const row = form.dimensions[index]
  if (!row) return
  const confirmed = await confirmAction({
    title: '删除评分维度？',
    message: `将删除维度“${row.name || '未命名维度'}”。`,
    detail:
      '该操作只影响之后开始评分的需求；已开始评分的评分表继续使用旧版本快照，不会回算。',
    confirmText: '删除维度',
    danger: true,
  })
  if (!confirmed) return
  form.dimensions.splice(index, 1)
}

function moveDimension(index: number, direction: -1 | 1): void {
  const target = index + direction
  if (target < 0 || target >= form.dimensions.length) return
  const [row] = form.dimensions.splice(index, 1)
  if (row) form.dimensions.splice(target, 0, row)
}

async function save(): Promise<void> {
  if (busy.value) return
  const nextErrors = validateTemplateValues(form, {
    existing: existingTemplates.value,
    currentId: editing.value ? templateId.value : undefined,
  })
  if (Object.keys(nextErrors).length > 0) {
    errors.value = nextErrors
    focusFirstError(nextErrors)
    pushToast('请修正模板配置中的错误后再保存', 'error')
    return
  }
  busy.value = true
  try {
    const result = editing.value
      ? store.updateTemplate(templateId.value, form)
      : store.createTemplate(form)
    if (!result.ok) {
      if (result.fieldErrors) {
        errors.value = result.fieldErrors
        focusFirstError(result.fieldErrors)
      }
      pushToast(result.message, 'error')
      return
    }
    saved.value = true
    if (editing.value) {
      const outcome = result.value as { changed: boolean; template: { currentVersion: number } }
      notifyStored(
        outcome.changed
          ? `模板已保存为新版本 v${outcome.template.currentVersion}`
          : '未检测到修改，未生成新版本',
        result.persisted,
      )
    } else {
      notifyStored('评分模板已创建', result.persisted)
    }
    await router.push('/templates')
  } finally {
    busy.value = false
  }
}

async function cancel(): Promise<void> {
  if (dirty.value) {
    const confirmed = await confirmAction({
      title: '放弃未保存的修改？',
      message: '模板配置有未保存的修改，离开后本次输入将丢失。',
      confirmText: '放弃修改',
      cancelText: '继续编辑',
      danger: true,
    })
    if (!confirmed) return
    saved.value = true
  }
  await router.push('/templates')
}

function switchToBuyer(): void {
  store.setRole('buyer')
  pushToast('已切换为采购专员', 'info')
}
</script>

<template>
  <PermissionDenied
    v-if="isReviewer"
    title="无权限编辑评分模板"
    reason="审核人只能查看模板与版本历史，不能新建、编辑、复制、重置或删除模板。"
  >
    <button type="button" class="btn btn--primary" @click="switchToBuyer">
      切换为采购专员
    </button>
    <RouterLink class="btn btn--ghost" to="/templates">返回模板列表</RouterLink>
  </PermissionDenied>

  <section v-else-if="missing" class="panel empty-state">
    <h1 tabindex="-1">模板不存在或已删除</h1>
    <p>找不到对应的评分模板。</p>
    <RouterLink class="btn btn--primary" to="/templates">返回模板列表</RouterLink>
  </section>

  <div v-else class="page form-page">
    <header class="page-header">
      <div>
        <h1 tabindex="-1">{{ editing ? '编辑评分模板' : '新建评分模板' }}</h1>
        <p class="page-header__subtitle">
          维度数量 {{ MIN_DIMENSIONS }}–{{ MAX_DIMENSIONS }} 个，名称不可重复，权重为 1–100
          的整数且合计必须恰好 100%。保存后生成不可变版本。
        </p>
      </div>
      <RouterLink class="btn btn--ghost" to="/templates">返回列表</RouterLink>
    </header>

    <form class="panel form" novalidate @submit.prevent="save">
      <ErrorSummary ref="errorSummary" :errors="errors" :field-id-for="fieldIdFor" />

      <div class="field">
        <label for="field-name">模板名称 <span class="required">（必填）</span></label>
        <input
          id="field-name"
          v-model="form.name"
          type="text"
          maxlength="30"
          autocomplete="off"
          :aria-invalid="Boolean(errors.name)"
          :aria-describedby="errors.name ? 'error-name' : 'hint-name'"
        />
        <p id="hint-name" class="field-hint">2–30 字，全局唯一（不区分大小写）。</p>
        <p v-if="errors.name" id="error-name" class="field-error">{{ errors.name }}</p>
      </div>

      <div class="weight-summary" :class="{ 'weight-summary--error': !weightIsValid }">
        <p id="weight-summary" tabindex="-1" aria-live="polite">
          权重合计：<strong>{{ totalWeight }}%</strong>
          <span v-if="!weightIsValid">（必须为 100%，当前不可保存）</span>
          <span v-else>（校验通过）</span>
        </p>
        <p v-if="errors.weightSum" class="field-error">{{ errors.weightSum }}</p>
      </div>

      <p v-if="errors.dimensions" id="error-dimensions" class="field-error">
        {{ errors.dimensions }}
      </p>

      <div class="dimension-list">
        <div v-for="(dimension, index) in form.dimensions" :key="dimension.id" class="dimension-row">
          <div class="dimension-row__order" aria-hidden="true">{{ index + 1 }}</div>
          <div class="field">
            <label :for="`field-dim.${dimension.id}.name`">
              维度名称 <span class="required">（必填）</span>
            </label>
            <input
              :id="`field-dim.${dimension.id}.name`"
              v-model="dimension.name"
              type="text"
              maxlength="20"
              :aria-invalid="Boolean(errors[`dim.${dimension.id}.name`])"
              :aria-describedby="errors[`dim.${dimension.id}.name`] ? `error-dim.${dimension.id}.name` : undefined"
            />
            <p
              v-if="errors[`dim.${dimension.id}.name`]"
              :id="`error-dim.${dimension.id}.name`"
              class="field-error"
            >
              {{ errors[`dim.${dimension.id}.name`] }}
            </p>
          </div>
          <div class="field dimension-row__weight">
            <label :for="`field-dim.${dimension.id}.weight`">
              权重（%） <span class="required">（必填）</span>
            </label>
            <input
              :id="`field-dim.${dimension.id}.weight`"
              v-model="dimension.weight"
              type="text"
              inputmode="numeric"
              maxlength="3"
              :aria-invalid="Boolean(errors[`dim.${dimension.id}.weight`])"
              :aria-describedby="errors[`dim.${dimension.id}.weight`] ? `error-dim.${dimension.id}.weight` : undefined"
            />
            <p
              v-if="errors[`dim.${dimension.id}.weight`]"
              :id="`error-dim.${dimension.id}.weight`"
              class="field-error"
            >
              {{ errors[`dim.${dimension.id}.weight`] }}
            </p>
          </div>
          <div class="field dimension-row__description">
            <label :for="`field-dim.${dimension.id}.description`">评分口径（可选，≤100 字）</label>
            <textarea
              :id="`field-dim.${dimension.id}.description`"
              v-model="dimension.description"
              rows="2"
              maxlength="100"
              :aria-invalid="Boolean(errors[`dim.${dimension.id}.description`])"
              :aria-describedby="errors[`dim.${dimension.id}.description`] ? `error-dim.${dimension.id}.description` : undefined"
            ></textarea>
            <p
              v-if="errors[`dim.${dimension.id}.description`]"
              :id="`error-dim.${dimension.id}.description`"
              class="field-error"
            >
              {{ errors[`dim.${dimension.id}.description`] }}
            </p>
          </div>
          <div class="dimension-row__actions">
            <button
              type="button"
              class="btn btn--ghost btn--small"
              :disabled="index === 0"
              :aria-label="`上移第 ${index + 1} 个维度`"
              @click="moveDimension(index, -1)"
            >
              上移
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--small"
              :disabled="index === form.dimensions.length - 1"
              :aria-label="`下移第 ${index + 1} 个维度`"
              @click="moveDimension(index, 1)"
            >
              下移
            </button>
            <button
              type="button"
              class="btn btn--danger btn--small"
              :disabled="form.dimensions.length <= MIN_DIMENSIONS"
              @click="removeDimension(index)"
            >
              删除维度
            </button>
          </div>
        </div>
      </div>

      <button
        id="dimension-add"
        type="button"
        class="btn btn--ghost"
        :disabled="form.dimensions.length >= MAX_DIMENSIONS"
        :aria-describedby="errors.dimensions ? 'error-dimensions' : undefined"
        @click="addDimension"
      >
        添加维度
      </button>

      <p class="page-note">
        保存时若名称、维度或权重发生变化，当前版本号 +1 并保留旧版本；已开始评分的需求继续使用其模板快照。
        <span v-if="editing && template">
          当前版本 v{{ template.currentVersion }}，最近更新 {{ formatDateTime(template.updatedAt) }}。
        </span>
      </p>

      <div class="form-actions">
        <button type="submit" class="btn btn--primary" :disabled="busy || !weightIsValid">
          {{ busy ? '保存中…' : '保存模板' }}
        </button>
        <button type="button" class="btn btn--ghost" :disabled="busy" @click="cancel">
          取消
        </button>
      </div>
    </form>
  </div>
</template>
