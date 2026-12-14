<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Requirement } from '../types/models'
import {
  CATEGORY_LABELS,
  METHOD_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from '../domain/labels'
import { charLength, formatDateTime, formatMoney } from '../domain/format'
import { dimensionWeightedText } from '../domain/scoring'
import { rankSuppliers } from '../domain/ranking'
import { actionDisabledReason } from '../domain/permissions'
import { validateReviewComment } from '../domain/validation'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import { exportRequirementExcel } from '../export/download'
import StatusBadge from '../components/StatusBadge.vue'
import RankingTable from '../components/RankingTable.vue'
import BaseDialog from '../components/BaseDialog.vue'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

const requirementId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
const requirement = computed<Requirement | undefined>(() =>
  store.findRequirement(requirementId.value),
)
const dimensions = computed(() => requirement.value?.templateSnapshot?.dimensions ?? [])
const ranking = computed(() =>
  requirement.value ? rankSuppliers(requirement.value.suppliers, dimensions.value) : null,
)

useDocumentTitle(() => (requirement.value ? `结果 · ${requirement.value.name}` : '评分结果'))

onMounted(() => {
  if (requirement.value?.status === 'draft') {
    router.replace(`/requirements/${requirement.value.id}/edit`)
  }
})
watch(requirement, (value) => {
  if (value?.status === 'draft') {
    router.replace(`/requirements/${value.id}/edit`)
  }
})

const exporting = ref(false)
const returnOpen = ref(false)
const returnCommentInput = ref<HTMLTextAreaElement | null>(null)
const returnComment = ref('')
const returnError = ref('')
const returnBusy = ref(false)
const completionComment = ref('')
const completeBusy = ref(false)

const isReviewer = computed(() => store.state.role === 'reviewer')
const canReview = computed(
  () =>
    !!requirement.value &&
    requirement.value.status === 'pending_review' &&
    isReviewer.value,
)
const canExport = computed(
  () =>
    !!requirement.value &&
    actionDisabledReason('exportExcel', store.state.role, requirement.value) === null,
)
const exportReason = computed(() =>
  requirement.value
    ? actionDisabledReason('exportExcel', store.state.role, requirement.value)
    : '需求不存在',
)
const completeBlockedReason = computed(() =>
  requirement.value
    ? actionDisabledReason('completeReview', store.state.role, requirement.value)
    : '需求不存在',
)

const rankingLabel = computed(() => {
  const status = requirement.value?.status
  if (status === 'scoring') return '暂定排名（评分未完成）'
  if (status === 'pending_review') return '待复核排名'
  if (status === 'completed') return '最终排名'
  return '排名'
})

function openReturnDialog(): void {
  returnComment.value = ''
  returnError.value = ''
  returnOpen.value = true
}

async function submitReturn(): Promise<void> {
  const target = requirement.value
  if (!target) return
  const error = validateReviewComment(returnComment.value)
  if (error) {
    returnError.value = error
    await nextTick()
    returnCommentInput.value?.focus()
    return
  }
  returnBusy.value = true
  try {
    const result = store.returnForChanges(target.id, returnComment.value)
    if (!result.ok) {
      returnError.value = result.message
      pushToast(result.message, 'error')
      return
    }
    returnOpen.value = false
    notifyStored('已退回修改，采购专员可继续编辑评分', result.persisted)
  } finally {
    returnBusy.value = false
  }
}

async function completeReview(): Promise<void> {
  const target = requirement.value
  if (!target || completeBusy.value) return
  if (completeBlockedReason.value) {
    pushToast(completeBlockedReason.value, 'error')
    return
  }
  const top = ranking.value?.ranked.slice(0, 3) ?? []
  const summaryText =
    top.length > 0
      ? top.map((entry) => `第 ${entry.rank} 名 ${entry.supplier.name}（${entry.totalText}）`).join('；')
      : '暂无完整评分'
  const confirmed = await confirmAction({
    title: '确认完成评审？',
    message: `将确认“${target.name}”的评审结果为最终结果，共 ${target.suppliers.length} 家供应商。`,
    detail: `最终排名：${summaryText}。完成后不可撤销，所有评分与评语只读；如需修正只能新建需求或重置演示数据。`,
    confirmText: '确认完成',
  })
  if (!confirmed) return
  completeBusy.value = true
  try {
    const result = store.completeReview(target.id, completionComment.value)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    notifyStored('评审已完成，可导出 Excel', result.persisted)
  } finally {
    completeBusy.value = false
  }
}

async function exportExcel(): Promise<void> {
  const target = requirement.value
  if (!target) return
  if (!canExport.value) {
    pushToast(exportReason.value ?? '完成复核后才能导出 Excel', 'error')
    return
  }
  exporting.value = true
  try {
    const fileName = await exportRequirementExcel(target, store.state.role)
    pushToast(`已导出 ${fileName}`)
  } catch (error) {
    pushToast(error instanceof Error ? error.message : '导出失败', 'error')
  } finally {
    exporting.value = false
  }
}

function dimensionScore(supplierId: string, dimensionId: string): number | undefined {
  return requirement.value?.suppliers.find((supplier) => supplier.id === supplierId)?.scores[
    dimensionId
  ]
}

function dimensionWeighted(supplierId: string, dimensionId: string, weight: number): string {
  const score = dimensionScore(supplierId, dimensionId)
  return score != null ? dimensionWeightedText(score, weight) : '—'
}

const completionCommentLength = computed(() => charLength(completionComment.value))
</script>

<template>
  <section v-if="!requirement" class="panel empty-state">
    <h1 tabindex="-1">需求不存在或已删除</h1>
    <p>找不到对应的采购需求，可能已被删除或链接有误。</p>
    <RouterLink class="btn btn--primary" to="/requirements">返回需求列表</RouterLink>
  </section>

  <div v-else-if="requirement.status === 'draft'" class="panel empty-state">
    <h1 tabindex="-1">草稿尚无评分结果</h1>
    <p>请先完善需求并开始评分。</p>
    <RouterLink class="btn btn--primary" :to="`/requirements/${requirement.id}/edit`">
      返回编辑
    </RouterLink>
  </div>

  <div v-else class="page result-page">
    <header class="page-header">
      <div>
        <p class="page-header__eyebrow">{{ requirement.code }}</p>
        <h1 tabindex="-1">{{ requirement.name }} · 评分结果</h1>
        <p class="page-header__subtitle">
          <StatusBadge :status="requirement.status" />
          <span class="page-header__status-text">
            {{ rankingLabel }} · 模板 {{ requirement.templateSnapshot?.name }}
            v{{ requirement.templateSnapshot?.version }}
          </span>
        </p>
      </div>
      <div class="page-header__actions">
        <RouterLink class="btn btn--ghost" :to="`/requirements/${requirement.id}`">
          返回详情
        </RouterLink>
        <RouterLink
          v-if="canReview"
          class="btn btn--ghost"
          :to="`/requirements/${requirement.id}/score`"
        >
          复核评分
        </RouterLink>
        <button
          v-if="canReview"
          type="button"
          class="btn btn--danger"
          @click="openReturnDialog"
        >
          退回修改
        </button>
        <button
          v-if="canReview"
          type="button"
          class="btn btn--primary"
          :disabled="completeBusy || Boolean(completeBlockedReason)"
          :title="completeBlockedReason ?? undefined"
          @click="completeReview"
        >
          {{ completeBusy ? '处理中…' : '确认完成' }}
        </button>
        <button
          type="button"
          class="btn btn--accent"
          :disabled="!canExport || exporting"
          :title="canExport ? undefined : exportReason ?? undefined"
          @click="exportExcel"
        >
          {{ exporting ? '导出中…' : '导出 Excel' }}
        </button>
      </div>
    </header>

    <div v-if="requirement.status === 'scoring'" class="banner banner--info" role="status">
      <strong>暂定排名：</strong>当前仍有供应商未完成评分，排名仅供参考，完成全部评分并提交复核后才会形成最终结果。
    </div>
    <div v-else-if="requirement.status === 'pending_review'" class="banner banner--warning" role="status">
      <strong>待复核：</strong>评分已提交，等待审核人复核。导出 Excel 需在确认完成后开放。
    </div>
    <div v-else-if="requirement.status === 'completed'" class="banner banner--success" role="status">
      <strong>评审已完成：</strong>以下为最终排名与评分，可直接导出 Excel。
    </div>

    <section class="panel" aria-labelledby="summary-heading">
      <h2 id="summary-heading">需求摘要</h2>
      <dl class="description-grid">
        <div><dt>需求编号</dt><dd>{{ requirement.code }}</dd></div>
        <div><dt>采购部门</dt><dd>{{ requirement.department }}</dd></div>
        <div><dt>负责人</dt><dd>{{ requirement.owner }}</dd></div>
        <div><dt>采购类别</dt><dd>{{ CATEGORY_LABELS[requirement.category] }}</dd></div>
        <div><dt>预算金额</dt><dd class="numeric">{{ formatMoney(requirement.budget) }}</dd></div>
        <div><dt>采购方式</dt><dd>{{ METHOD_LABELS[requirement.method] }}</dd></div>
        <div><dt>期望交付日期</dt><dd>{{ requirement.expectedDeliveryDate }}</dd></div>
        <div><dt>评分模板</dt><dd>{{ requirement.templateSnapshot?.name }} v{{ requirement.templateSnapshot?.version }}</dd></div>
      </dl>
    </section>

    <section v-if="canReview" class="panel review-action" aria-labelledby="review-action-heading">
      <h2 id="review-action-heading">复核操作</h2>
      <p class="muted">
        可先进入复核评分调整分数与评语；确认完成后结果只读。退回修改必须填写复核意见。
      </p>
      <div class="field">
        <label for="completion-comment">复核意见（确认完成时可选）</label>
        <textarea
          id="completion-comment"
          v-model="completionComment"
          rows="3"
          maxlength="500"
          placeholder="例如：评分依据完整，同意确认结果。"
        ></textarea>
        <p class="field-hint">{{ completionCommentLength }}/500 字。</p>
      </div>
      <div class="panel__actions">
        <RouterLink class="btn btn--primary" :to="`/requirements/${requirement.id}/score`">
          进入复核评分
        </RouterLink>
        <button type="button" class="btn btn--danger" @click="openReturnDialog">退回修改</button>
        <button
          type="button"
          class="btn btn--accent"
          :disabled="completeBusy || Boolean(completeBlockedReason)"
          :title="completeBlockedReason ?? undefined"
          @click="completeReview"
        >
          确认完成
        </button>
      </div>
    </section>

    <section class="panel" aria-labelledby="ranking-heading">
      <h2 id="ranking-heading">{{ rankingLabel }}</h2>
      <p class="muted">
        排名按加权总分降序；同分并列、后续名次跳号（1、1、3）；未完成评分的供应商不参与排名。
      </p>
      <RankingTable :requirement="requirement" caption="评分结果与排名" />
    </section>

    <section v-if="ranking && ranking.ranked.length > 0" class="panel" aria-labelledby="detail-heading">
      <h2 id="detail-heading">维度明细</h2>
      <details
        v-for="entry in ranking.ranked"
        :key="entry.supplier.id"
        class="detail-accordion"
      >
        <summary>
          第 {{ entry.rank }} 名 · {{ entry.supplier.name }} · 加权总分 {{ entry.totalText }}
        </summary>
        <p class="table-hint">表格可左右滑动查看完整维度明细。</p>
        <div class="table-scroll" tabindex="0" aria-label="维度得分明细，可横向滚动">
          <table class="data-table">
            <caption class="sr-only">{{ entry.supplier.name }} 的维度得分明细</caption>
            <thead>
              <tr>
                <th scope="col">维度</th>
                <th scope="col" class="numeric">权重（%）</th>
                <th scope="col" class="numeric">得分</th>
                <th scope="col" class="numeric">加权得分</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="dimension in dimensions" :key="dimension.id">
                <td>{{ dimension.name }}</td>
                <td class="numeric">{{ dimension.weight }}</td>
                <td class="numeric">{{ dimensionScore(entry.supplier.id, dimension.id) ?? '—' }}</td>
                <td class="numeric">
                  {{ dimensionWeighted(entry.supplier.id, dimension.id, dimension.weight) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>

    <section class="panel" aria-labelledby="review-info-heading">
      <h2 id="review-info-heading">复核信息</h2>
      <dl class="description-grid description-grid--single">
        <div><dt>复核人</dt><dd>{{ requirement.reviewedBy ? ROLE_LABELS[requirement.reviewedBy] : '—' }}</dd></div>
        <div><dt>复核时间</dt><dd>{{ formatDateTime(requirement.reviewedAt) }}</dd></div>
        <div><dt>复核意见</dt><dd class="long-text">{{ requirement.reviewComment || '—' }}</dd></div>
        <div v-if="requirement.lastReturnedAt">
          <dt>最近退回</dt>
          <dd>{{ formatDateTime(requirement.lastReturnedAt) }}：{{ requirement.lastReturnReason }}</dd>
        </div>
        <div><dt>提交复核时间</dt><dd>{{ formatDateTime(requirement.submittedAt) }}</dd></div>
      </dl>
    </section>

    <p class="page-note">
      导出文件包含“排名汇总”“评分明细”“说明”三个工作表，内容与本页一致；导出不会改变需求状态或数据。
    </p>

    <BaseDialog
      :open="returnOpen"
      title="退回修改"
      description="请填写复核意见，采购专员将根据意见修改后重新提交。"
      size="sm"
      @close="returnOpen = false"
    >
      <div class="field">
        <label for="return-comment">复核意见 <span class="required">（必填）</span></label>
        <textarea
          id="return-comment"
          ref="returnCommentInput"
          v-model="returnComment"
          rows="4"
          maxlength="500"
          data-autofocus
          :aria-invalid="Boolean(returnError)"
          :aria-describedby="returnError ? 'return-error' : undefined"
        ></textarea>
        <p class="field-hint">{{ returnComment.length }}/500 字。</p>
        <p v-if="returnError" id="return-error" class="field-error" role="alert">
          {{ returnError }}
        </p>
      </div>
      <template #footer>
        <button type="button" class="btn btn--ghost" @click="returnOpen = false">取消</button>
        <button type="button" class="btn btn--danger" :disabled="returnBusy" @click="submitReturn">
          {{ returnBusy ? '处理中…' : '确认退回' }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>
