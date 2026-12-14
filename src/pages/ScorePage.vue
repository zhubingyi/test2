<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { FieldErrors, ScoreDraft } from '../types/models'
import {
  STATUS_LABELS,
  ROLE_LABELS,
} from '../domain/labels'
import { charLength, formatClock, formatDateTime } from '../domain/format'
import {
  dimensionWeightedText,
  isValidScore,
  totalText,
} from '../domain/scoring'
import {
  parseScoreInput,
  validateScoreDrafts,
  validateScoreInput,
} from '../domain/validation'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import {
  useDiscardSignal,
  useUnsavedChanges,
} from '../composables/useUnsavedChanges'
import StatusBadge from '../components/StatusBadge.vue'
import ScoreCard from '../components/ScoreCard.vue'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

const requirementId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
const requirement = computed(() => store.findRequirement(requirementId.value))
const dimensions = computed(() => requirement.value?.templateSnapshot?.dimensions ?? [])

useDocumentTitle(() => (requirement.value ? `评分 · ${requirement.value.name}` : '评分表'))

const mode = computed<'missing' | 'redirect' | 'edit-buyer' | 'review' | 'readonly'>(() => {
  const target = requirement.value
  if (!target) return 'missing'
  if (target.status === 'draft') return 'redirect'
  if (target.status === 'completed') return 'readonly'
  if (target.status === 'scoring') {
    return store.state.role === 'buyer' ? 'edit-buyer' : 'readonly'
  }
  return store.state.role === 'reviewer' ? 'review' : 'readonly'
})

const editable = computed(() => mode.value === 'edit-buyer' || mode.value === 'review')

const readonlyReason = computed(() => {
  const target = requirement.value
  if (!target) return ''
  if (target.status === 'completed') return '评审已完成，所有评分只读。'
  if (target.status === 'scoring' && store.state.role === 'reviewer') {
    return '待采购专员提交复核，当前为只读预览。'
  }
  if (target.status === 'pending_review' && store.state.role === 'buyer') {
    return '等待审核人复核，当前为只读。'
  }
  return ''
})

onMounted(() => {
  if (mode.value === 'redirect' && requirement.value) {
    router.replace(`/requirements/${requirement.value.id}`)
  }
})

watch(mode, (value) => {
  if (value === 'redirect' && requirement.value) {
    router.replace(`/requirements/${requirement.value.id}`)
  }
})

const drafts = reactive<ScoreDraft[]>([])
const currentSupplierId = ref('')
const originalSnapshot = ref('[]')
const saved = ref(false)
const fieldErrors = ref<FieldErrors>({})
const busy = ref(false)
const totalAnnouncement = ref('')
let announceTimer: ReturnType<typeof setTimeout> | null = null

const draftSnapshot = computed(() => JSON.stringify(drafts))
const dirty = computed(() => !saved.value && draftSnapshot.value !== originalSnapshot.value)

useUnsavedChanges(
  () => dirty.value,
  '评分表有未保存的修改，离开后本次输入将丢失。',
)

function loadDrafts(): void {
  const target = requirement.value
  if (!target) return
  const next = target.suppliers.map((supplier) => {
    const scores: Record<string, string> = {}
    for (const dimension of dimensions.value) {
      const score = supplier.scores[dimension.id]
      scores[dimension.id] = isValidScore(score) ? String(score) : ''
    }
    return {
      supplierId: supplier.id,
      scores,
      comment: supplier.comment,
    } satisfies ScoreDraft
  })
  drafts.splice(0, drafts.length, ...next)
  const stillExists = next.some((draft) => draft.supplierId === currentSupplierId.value)
  if (!stillExists) currentSupplierId.value = next[0]?.supplierId ?? ''
  originalSnapshot.value = JSON.stringify(drafts)
  saved.value = false
  fieldErrors.value = {}
}

loadDrafts()
useDiscardSignal(loadDrafts)

const currentDraft = computed(() =>
  drafts.find((draft) => draft.supplierId === currentSupplierId.value),
)
const currentSupplier = computed(() =>
  requirement.value?.suppliers.find((supplier) => supplier.id === currentSupplierId.value),
)
const currentIndex = computed(() =>
  drafts.findIndex((draft) => draft.supplierId === currentSupplierId.value),
)

function draftValidScores(draft: ScoreDraft): number[] {
  return dimensions.value
    .map((dimension) => parseScoreInput(draft.scores[dimension.id] ?? ''))
    .filter((value): value is number => value !== null)
}

function draftCompletion(draft: ScoreDraft) {
  const filled = draftValidScores(draft).length
  return {
    filled,
    total: dimensions.value.length,
    complete: dimensions.value.length > 0 && filled === dimensions.value.length,
  }
}

function draftTotalRaw(draft: ScoreDraft): number | null {
  let sum = 0
  for (const dimension of dimensions.value) {
    const value = parseScoreInput(draft.scores[dimension.id] ?? '')
    if (value === null) return null
    sum += value * dimension.weight
  }
  return sum
}

function draftTotalText(draft: ScoreDraft): string {
  const raw = draftTotalRaw(draft)
  return raw === null ? '—' : totalText(raw)
}

const currentTotalText = computed(() =>
  currentDraft.value ? draftTotalText(currentDraft.value) : '—',
)
const currentCompletion = computed(() =>
  currentDraft.value
    ? draftCompletion(currentDraft.value)
    : { filled: 0, total: dimensions.value.length, complete: false },
)
const completedSupplierCount = computed(
  () => drafts.filter((draft) => draftCompletion(draft).complete).length,
)

watch(currentTotalText, (value) => {
  if (announceTimer) clearTimeout(announceTimer)
  announceTimer = setTimeout(() => {
    totalAnnouncement.value = `当前供应商加权总分：${value}`
  }, 400)
})

onBeforeUnmount(() => {
  if (announceTimer) clearTimeout(announceTimer)
})

const localValidation = computed(() =>
  validateScoreDrafts(
    drafts.map((draft) => ({
      supplierId: draft.supplierId,
      supplierName:
        requirement.value?.suppliers.find((supplier) => supplier.id === draft.supplierId)?.name ??
        '未知供应商',
      scores: draft.scores,
      comment: draft.comment,
    })),
    dimensions.value,
    { requireComplete: true, requireComments: true },
  ),
)

const submitReasons = computed(() => localValidation.value.reasons)
const reviewMode = computed(() => mode.value === 'review')
const reviewerAdjusted = computed(() =>
  requirement.value?.suppliers.some((supplier) => supplier.scoreUpdatedBy === 'reviewer'),
)

const commentLength = computed(() =>
  currentDraft.value ? charLength(currentDraft.value.comment) : 0,
)

const currentComment = computed({
  get: () => currentDraft.value?.comment ?? '',
  set: (value: string) => {
    if (currentDraft.value) currentDraft.value.comment = value
  },
})

function supplierName(supplierId: string): string {
  return (
    requirement.value?.suppliers.find((supplier) => supplier.id === supplierId)?.name ??
    '未知供应商'
  )
}

function completionLabel(draft: ScoreDraft): string {
  const completion = draftCompletion(draft)
  if (completion.total === 0) return '无维度'
  if (completion.complete) return '已完成'
  if (completion.filled === 0) return '未开始'
  return `进行中 ${completion.filled}/${completion.total}`
}

function inlineScoreError(dimensionId: string): string {
  const draft = currentDraft.value
  if (!draft) return ''
  const key = `score.${draft.supplierId}.${dimensionId}`
  const explicit = fieldErrors.value[key]
  if (explicit) return explicit
  return validateScoreInput(draft.scores[dimensionId] ?? '') ?? ''
}

function weightedText(dimensionId: string, weight: number): string {
  const draft = currentDraft.value
  if (!draft) return '—'
  const value = parseScoreInput(draft.scores[dimensionId] ?? '')
  return value === null ? '—' : dimensionWeightedText(value, weight)
}

function setScore(dimensionId: string, value: string): void {
  const draft = currentDraft.value
  if (!draft) return
  draft.scores[dimensionId] = value
  delete fieldErrors.value[`score.${draft.supplierId}.${dimensionId}`]
}

function adjustScore(dimensionId: string, delta: number): void {
  const draft = currentDraft.value
  if (!draft) return
  const raw = draft.scores[dimensionId] ?? ''
  const base = /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : 0
  const next = Math.min(100, Math.max(0, base + delta))
  setScore(dimensionId, String(next))
}

async function switchSupplier(supplierId: string): Promise<void> {
  if (supplierId === currentSupplierId.value) return
  if (dirty.value) {
    const confirmed = await confirmAction({
      title: '切换供应商？',
      message: '当前评分尚未保存。切换供应商后已输入内容仍会保留在页面，但不会写入本地存储。',
      detail: '点击“保存评分”会把全部供应商的分数与评语一起保存。',
      confirmText: '继续切换',
    })
    if (!confirmed) return
  }
  currentSupplierId.value = supplierId
}

function focusFirstError(errors: FieldErrors): void {
  const scoreKey = Object.keys(errors).find((key) => key.startsWith('score.'))
  const commentKey = Object.keys(errors).find((key) => key.startsWith('comment.'))
  const supplierId = scoreKey?.split('.')[1] ?? commentKey?.split('.')[1]
  if (supplierId && supplierId !== currentSupplierId.value) {
    currentSupplierId.value = supplierId
  }
  nextTick(() => {
    if (scoreKey) {
      const [, targetSupplierId, dimensionId] = scoreKey.split('.')
      const element = document.getElementById(`score-${targetSupplierId}-${dimensionId}`)
      if (element instanceof HTMLElement) {
        element.focus()
        element.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
      }
    }
    if (commentKey) {
      const targetSupplierId = commentKey.split('.')[1]
      document.getElementById(`comment-${targetSupplierId}`)?.focus()
    }
  })
}

function buildPayload(): ScoreDraft[] {
  return drafts.map((draft) => ({
    supplierId: draft.supplierId,
    scores: { ...draft.scores },
    comment: draft.comment,
  }))
}

async function save(): Promise<void> {
  const target = requirement.value
  if (!target || !editable.value || busy.value) return
  busy.value = true
  try {
    const result = store.saveScores(target.id, buildPayload())
    if (!result.ok) {
      if (result.fieldErrors) {
        fieldErrors.value = result.fieldErrors
        focusFirstError(result.fieldErrors)
      }
      pushToast(result.message, 'error')
      return
    }
    loadDrafts()
    if (result.value.changedSuppliers === 0) {
      pushToast('没有需要保存的修改', 'info')
      return
    }
    notifyStored(
      reviewMode.value
        ? `复核评分已保存 ${formatClock(new Date())}`
        : `已保存 ${formatClock(new Date())}`,
      result.persisted,
    )
  } finally {
    busy.value = false
  }
}

async function submitReview(): Promise<void> {
  const target = requirement.value
  if (!target || mode.value !== 'edit-buyer' || busy.value) return
  const validation = localValidation.value
  if (!validation.canSubmit) {
    fieldErrors.value = validation.fieldErrors
    focusFirstError(validation.fieldErrors)
    pushToast(validation.reasons[0] ?? '评分尚未完成，无法提交复核', 'error')
    return
  }
  const totals = drafts
    .map((draft) => draftTotalText(draft))
    .filter((value) => value !== '—')
  const confirmed = await confirmAction({
    title: '提交复核？',
    message: `将保存当前评分并提交 ${drafts.length} 家供应商的评分表给审核人复核。`,
    detail: `模板：${target.templateSnapshot?.name ?? '—'} v${target.templateSnapshot?.version ?? '—'}；总分范围：${
      totals.length > 0
        ? `${Math.min(...totals.map(Number)).toFixed(2)} ～ ${Math.max(...totals.map(Number)).toFixed(2)}`
        : '—'
    }。提交后采购专员转为只读，需审核人退回才能修改。`,
    confirmText: '提交复核',
  })
  if (!confirmed) return

  busy.value = true
  try {
    // 若页面存在未保存输入，先保存再提交，避免提交旧数据。
    if (dirty.value) {
      const saveResult = store.saveScores(target.id, buildPayload())
      if (!saveResult.ok) {
        if (saveResult.fieldErrors) {
          fieldErrors.value = saveResult.fieldErrors
          focusFirstError(saveResult.fieldErrors)
        }
        pushToast(saveResult.message, 'error')
        return
      }
      loadDrafts()
    }
    const result = store.submitReview(target.id)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    saved.value = true
    notifyStored('已提交复核，等待审核人处理', result.persisted)
    await router.push(`/requirements/${target.id}/result`)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="mode === 'missing'" class="panel empty-state">
    <h1 tabindex="-1">需求不存在或已删除</h1>
    <p>找不到对应的采购需求，可能已被删除或链接有误。</p>
    <RouterLink class="btn btn--primary" to="/requirements">返回需求列表</RouterLink>
  </section>

  <section v-else-if="mode === 'redirect'" class="panel empty-state">
    <h1 tabindex="-1">正在打开需求详情</h1>
    <p>草稿需要先点击“开始评分”后才能进入评分表。</p>
    <RouterLink
      v-if="requirement"
      class="btn btn--primary"
      :to="`/requirements/${requirement.id}`"
    >
      返回需求详情
    </RouterLink>
  </section>

  <div v-else-if="requirement" class="page score-page">
    <header class="page-header">
      <div>
        <p class="page-header__eyebrow">评分表 · {{ requirement.code }}</p>
        <h1 tabindex="-1">{{ requirement.name }}</h1>
        <p class="page-header__subtitle">
          <StatusBadge :status="requirement.status" />
          <span class="page-header__status-text">
            模板：{{ requirement.templateSnapshot?.name }}
            v{{ requirement.templateSnapshot?.version }} ·
            评分进度：{{ completedSupplierCount }}/{{ requirement.suppliers.length }} 家已完成
          </span>
        </p>
      </div>
      <div class="page-header__actions">
        <RouterLink class="btn btn--ghost" :to="`/requirements/${requirement.id}`">
          返回详情
        </RouterLink>
        <RouterLink
          v-if="requirement.status !== 'draft'"
          class="btn btn--ghost"
          :to="`/requirements/${requirement.id}/result`"
        >
          查看结果
        </RouterLink>
      </div>
    </header>

    <div v-if="reviewMode" class="banner banner--review" role="status">
      <strong>复核模式：</strong>你正在以审核人身份调整评分。保存后状态仍为“待复核”，
      请到结果页执行“确认完成”或“退回修改”。
      <span v-if="reviewerAdjusted" class="banner__tag">复核人已调整评分</span>
    </div>
    <div v-else-if="!editable" class="banner banner--info" role="status">
      <strong>只读预览：</strong>{{ readonlyReason }}
    </div>
    <div v-else-if="requirement.lastReturnedAt" class="banner banner--warning" role="status">
      <strong>退回后修改：</strong>请根据复核意见修改评分并重新提交。
      <p v-if="requirement.lastReturnReason">退回原因：{{ requirement.lastReturnReason }}</p>
    </div>

    <div v-if="requirement.suppliers.length === 0" class="panel empty-state">
      <h2>没有可评分的供应商</h2>
      <p>该需求尚未添加供应商/投标方案，无法评分。</p>
    </div>

    <template v-else>
      <nav class="supplier-tabs" aria-label="供应商评分导航">
        <button
          v-for="draft in drafts"
          :key="draft.supplierId"
          type="button"
          class="supplier-tab"
          :class="{ 'is-active': draft.supplierId === currentSupplierId }"
          :aria-pressed="draft.supplierId === currentSupplierId"
          @click="switchSupplier(draft.supplierId)"
        >
          <span class="supplier-tab__name">{{ supplierName(draft.supplierId) }}</span>
          <span class="supplier-tab__meta">{{ completionLabel(draft) }}</span>
          <span class="supplier-tab__total">
            {{ draftCompletion(draft).complete ? draftTotalText(draft) : '—' }}
          </span>
        </button>
      </nav>

      <div class="score-layout">
        <section class="score-main" aria-labelledby="score-heading">
          <h2 id="score-heading">
            {{ supplierName(currentSupplierId) }}
            <span class="score-main__index">第 {{ currentIndex + 1 }} / {{ drafts.length }} 家</span>
          </h2>
          <p class="muted">
            每个维度输入 0–100 的整数；输入后立即计算加权得分，无需点击计算按钮。
            支持键盘上下方向键微调。
          </p>

          <div class="score-cards">
            <ScoreCard
              v-for="dimension in dimensions"
              :key="dimension.id"
              :dimension="dimension"
              :model-value="currentDraft?.scores[dimension.id] ?? ''"
              :error="inlineScoreError(dimension.id)"
              :weighted-text="weightedText(dimension.id, dimension.weight)"
              :readonly="!editable"
              :input-id="`score-${currentSupplierId}-${dimension.id}`"
              @update:model-value="setScore(dimension.id, $event)"
              @adjust="adjustScore(dimension.id, $event)"
            />
          </div>
          <p v-if="dimensions.length === 0" class="inline-empty">
            模板快照维度缺失，无法评分。
          </p>
        </section>

        <aside class="score-summary" aria-labelledby="summary-heading">
          <h2 id="summary-heading">评分汇总</h2>
          <p class="score-summary__label">当前供应商加权总分</p>
          <p class="score-total">{{ currentTotalText }}</p>
          <p class="score-summary__progress" aria-live="polite">
            已完成 {{ currentCompletion.filled }}/{{ currentCompletion.total }} 项
            <span v-if="!currentCompletion.complete">（总分仅在全部维度完成后显示）</span>
          </p>
          <div class="sr-only" aria-live="polite">{{ totalAnnouncement }}</div>

          <div class="field">
            <label :for="`comment-${currentSupplierId}`">
              总体评语 <span class="required">（提交复核前必填）</span>
            </label>
            <textarea
              :id="`comment-${currentSupplierId}`"
              v-model="currentComment"
              rows="4"
              maxlength="500"
              :readonly="!editable"
              :aria-invalid="Boolean(fieldErrors[`comment.${currentSupplierId}`])"
              :aria-describedby="fieldErrors[`comment.${currentSupplierId}`] ? `error-comment-${currentSupplierId}` : `hint-comment-${currentSupplierId}`"
            ></textarea>
            <p :id="`hint-comment-${currentSupplierId}`" class="field-hint">
              {{ commentLength }}/500 字。
            </p>
            <p
              v-if="fieldErrors[`comment.${currentSupplierId}`]"
              :id="`error-comment-${currentSupplierId}`"
              class="field-error"
            >
              {{ fieldErrors[`comment.${currentSupplierId}`] }}
            </p>
          </div>

          <div v-if="editable" class="score-summary__actions">
            <button type="button" class="btn btn--primary" :disabled="busy" @click="save">
              {{ busy ? '处理中…' : reviewMode ? '保存复核评分' : '保存评分' }}
            </button>
            <button
              v-if="mode === 'edit-buyer'"
              type="button"
              class="btn btn--accent"
              :disabled="busy || !localValidation.canSubmit"
              :title="localValidation.canSubmit ? undefined : submitReasons[0]"
              @click="submitReview"
            >
              提交复核
            </button>
            <p v-if="mode === 'edit-buyer' && submitReasons.length > 0" class="score-summary__reasons">
              暂不能提交：
            </p>
            <ul v-if="mode === 'edit-buyer' && submitReasons.length > 0" class="reason-list">
              <li v-for="(reason, index) in submitReasons" :key="index">{{ reason }}</li>
            </ul>
            <p v-if="reviewMode" class="field-hint">
              复核模式保存后状态仍为待复核；确认完成或退回请在结果页操作。
            </p>
          </div>

          <div v-else class="score-summary__readonly">
            <p class="muted">{{ readonlyReason }}</p>
            <RouterLink
              class="btn btn--ghost"
              :to="`/requirements/${requirement.id}/result`"
            >
              查看结果与排名
            </RouterLink>
          </div>

          <p class="field-hint">
            最近评分角色：
            {{ ROLE_LABELS[currentSupplier?.scoreUpdatedBy ?? store.state.role] }}
            <span v-if="currentSupplier?.scoreUpdatedAt">
              · {{ formatDateTime(currentSupplier.scoreUpdatedAt) }}
            </span>
          </p>
        </aside>
      </div>
    </template>

    <p class="page-note">
      评分保存的是全部供应商的分数与评语，不是只保存当前供应商。当前状态：
      {{ STATUS_LABELS[requirement.status] }}。角色切换不会改变已保存数据。
    </p>
  </div>
</template>
