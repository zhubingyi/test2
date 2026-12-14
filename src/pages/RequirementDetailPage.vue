<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Requirement } from '../types/models'
import {
  CATEGORY_LABELS,
  METHOD_LABELS,
  ROLE_LABELS,
  STATUS_DESCRIPTIONS,
  STATUS_LABELS,
} from '../domain/labels'
import { formatDateTime, formatMoney } from '../domain/format'
import {
  actionDisabledReason,
  can,
  type Action,
} from '../domain/permissions'
import {
  completedSupplierCount,
  supplierCompletion,
  supplierTotalText,
} from '../domain/scoring'
import { rankSuppliers } from '../domain/ranking'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import { exportRequirementExcel } from '../export/download'
import StatusBadge from '../components/StatusBadge.vue'
import RankingTable from '../components/RankingTable.vue'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

const requirementId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
const requirement = computed<Requirement | undefined>(() =>
  store.findRequirement(requirementId.value),
)

useDocumentTitle(() => requirement.value?.name ?? '需求详情')

const dimensions = computed(() => requirement.value?.templateSnapshot?.dimensions ?? [])
const completedCount = computed(() =>
  requirement.value ? completedSupplierCount(requirement.value, dimensions.value) : 0,
)
const ranking = computed(() =>
  requirement.value ? rankSuppliers(requirement.value.suppliers, dimensions.value) : null,
)
const showReturnBanner = computed(() => {
  const target = requirement.value
  if (!target || target.status !== 'scoring' || !target.lastReturnedAt) return false
  if (!target.submittedAt) return true
  return Date.parse(target.lastReturnedAt) > Date.parse(target.submittedAt)
})
const busy = ref(false)
const exporting = ref(false)

function reason(action: Action): string | null {
  return requirement.value
    ? actionDisabledReason(action, store.state.role, requirement.value)
    : '需求不存在'
}

function actionAria(action: Action, label: string): string {
  const blocked = reason(action)
  return blocked
    ? `${label}（不可用：${blocked}）`
    : `${label} ${requirement.value?.name ?? ''}`
}

function supplierProgress(supplierId: string): string {
  const target = requirement.value
  if (!target) return '—'
  const supplier = target.suppliers.find((item) => item.id === supplierId)
  if (!supplier) return '—'
  const completion = supplierCompletion(supplier, dimensions.value)
  return `${completion.filled}/${completion.total} 项`
}

function supplierTotal(supplierId: string): string {
  const target = requirement.value
  if (!target) return '—'
  const supplier = target.suppliers.find((item) => item.id === supplierId)
  return supplier ? supplierTotalText(supplier, dimensions.value) : '—'
}

function rankingLabel(): string {
  const status = requirement.value?.status
  if (status === 'scoring') return '暂定排名（评分未完成）'
  if (status === 'pending_review') return '待复核排名'
  if (status === 'completed') return '最终排名'
  return '排名'
}

async function startScoring(): Promise<void> {
  const target = requirement.value
  if (!target) return
  const blocked = reason('startScoring')
  if (blocked) {
    pushToast(blocked, 'error')
    return
  }
  busy.value = true
  try {
    const result = store.startScoring(target.id)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    notifyStored('已开始评分，模板版本已固化', result.persisted)
    await router.push(`/requirements/${target.id}/score`)
  } finally {
    busy.value = false
  }
}

async function submitReview(): Promise<void> {
  const target = requirement.value
  if (!target) return
  const blocked = reason('submitReview')
  if (blocked) {
    pushToast(blocked, 'error')
    return
  }
  const totals = target.suppliers
    .map((supplier) => supplierTotalText(supplier, dimensions.value))
    .filter((text) => text !== '—')
  const confirmed = await confirmAction({
    title: '提交复核？',
    message: `将提交 ${target.suppliers.length} 家供应商的评分，模板 ${target.templateSnapshot?.name ?? '—'} v${target.templateSnapshot?.version ?? '—'}。`,
    detail: `总分范围：${totals.length > 0 ? `${Math.min(...totals.map(Number)).toFixed(2)} ～ ${Math.max(...totals.map(Number)).toFixed(2)}` : '—'}。提交后需审核人复核，期间采购专员只读。`,
    confirmText: '提交复核',
  })
  if (!confirmed) return
  busy.value = true
  try {
    const result = store.submitReview(target.id)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    notifyStored('已提交复核，等待审核人处理', result.persisted)
    await router.push(`/requirements/${target.id}/result`)
  } finally {
    busy.value = false
  }
}

async function removeRequirement(): Promise<void> {
  const target = requirement.value
  if (!target) return
  const confirmed = await confirmAction({
    title: '删除采购需求？',
    message: `将删除“${target.name}”（${target.code}）及其全部供应商评分。`,
    detail: '删除后不可恢复，需求编号不会被回收。',
    confirmText: '删除需求',
    danger: true,
  })
  if (!confirmed) return
  const result = store.deleteRequirement(target.id)
  if (!result.ok) {
    pushToast(result.message, 'error')
    return
  }
  notifyStored('采购需求已删除', result.persisted)
  await router.push('/requirements')
}

async function exportExcel(): Promise<void> {
  const target = requirement.value
  if (!target) return
  const blocked = reason('exportExcel')
  if (blocked) {
    pushToast(blocked, 'error')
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
</script>

<template>
  <section v-if="!requirement" class="panel empty-state">
    <h1 tabindex="-1">需求不存在或已删除</h1>
    <p>找不到对应的采购需求，可能已被删除或链接有误。</p>
    <RouterLink class="btn btn--primary" to="/requirements">返回需求列表</RouterLink>
  </section>

  <div v-else class="page detail-page">
    <header class="page-header">
      <div>
        <p class="page-header__eyebrow">{{ requirement.code }}</p>
        <h1 tabindex="-1">{{ requirement.name }}</h1>
        <p class="page-header__subtitle">
          <StatusBadge :status="requirement.status" />
          <span class="page-header__status-text">{{ STATUS_DESCRIPTIONS[requirement.status] }}</span>
        </p>
      </div>
      <div class="page-header__actions">
        <RouterLink class="btn btn--ghost" to="/requirements">返回列表</RouterLink>
        <template v-if="store.state.role === 'buyer' && requirement.status === 'draft'">
          <RouterLink
            class="btn btn--ghost"
            :to="`/requirements/${requirement.id}/edit`"
          >
            编辑需求
          </RouterLink>
          <button
            type="button"
            class="btn btn--primary"
            :disabled="Boolean(reason('startScoring')) || busy"
            :title="reason('startScoring') ?? undefined"
            :aria-label="actionAria('startScoring', '开始评分')"
            @click="startScoring"
          >
            开始评分
          </button>
          <button type="button" class="btn btn--danger" @click="removeRequirement">
            删除需求
          </button>
        </template>
        <template
          v-else-if="store.state.role === 'buyer' && requirement.status === 'scoring'"
        >
          <RouterLink
            class="btn btn--primary"
            :to="`/requirements/${requirement.id}/score`"
          >
            继续评分
          </RouterLink>
          <button
            type="button"
            class="btn btn--ghost"
            :disabled="Boolean(reason('submitReview')) || busy"
            :title="reason('submitReview') ?? undefined"
            :aria-label="actionAria('submitReview', '提交复核')"
            @click="submitReview"
          >
            提交复核
          </button>
          <RouterLink
            class="btn btn--ghost"
            :to="`/requirements/${requirement.id}/result`"
          >
            查看结果
          </RouterLink>
        </template>
        <template
          v-else-if="store.state.role === 'reviewer' && requirement.status === 'pending_review'"
        >
          <RouterLink
            class="btn btn--primary"
            :to="`/requirements/${requirement.id}/score`"
          >
            复核评分
          </RouterLink>
          <RouterLink
            class="btn btn--ghost"
            :to="`/requirements/${requirement.id}/result`"
          >
            查看结果
          </RouterLink>
        </template>
        <template v-else>
          <RouterLink
            v-if="requirement.status === 'scoring' || requirement.status === 'pending_review'"
            class="btn btn--ghost"
            :to="`/requirements/${requirement.id}/score`"
          >
            查看评分
          </RouterLink>
          <RouterLink
            v-if="requirement.status !== 'draft'"
            class="btn btn--ghost"
            :to="`/requirements/${requirement.id}/result`"
          >
            查看结果
          </RouterLink>
          <button
            v-if="requirement.status === 'completed'"
            type="button"
            class="btn btn--primary"
            :disabled="exporting"
            :aria-label="actionAria('exportExcel', '导出 Excel')"
            @click="exportExcel"
          >
            {{ exporting ? '导出中…' : '导出 Excel' }}
          </button>
        </template>
      </div>
    </header>

    <div v-if="showReturnBanner" class="banner banner--warning" role="status">
      <strong>已退回：</strong>请根据复核意见修改后重新提交。
      <p v-if="requirement.lastReturnReason">退回原因：{{ requirement.lastReturnReason }}</p>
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
        <div><dt>当前状态</dt><dd>{{ STATUS_LABELS[requirement.status] }}</dd></div>
        <div class="description-grid__wide">
          <dt>需求描述</dt>
          <dd class="long-text">{{ requirement.description }}</dd>
        </div>
      </dl>
    </section>

    <div class="split">
      <section class="panel" aria-labelledby="template-heading">
        <h2 id="template-heading">评分模板</h2>
        <template v-if="requirement.templateSnapshot">
          <p>
            <strong>{{ requirement.templateSnapshot.name }}</strong>
            　版本 v{{ requirement.templateSnapshot.version }}（已固化快照）
          </p>
          <p class="table-hint">表格可左右滑动查看完整维度。</p>
          <div class="table-scroll" tabindex="0" aria-label="模板维度表，可横向滚动">
            <table class="data-table">
              <caption class="sr-only">当前评分模板维度与权重</caption>
              <thead>
                <tr>
                  <th scope="col">维度</th>
                  <th scope="col" class="numeric">权重</th>
                  <th scope="col">评分口径</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="dimension in dimensions" :key="dimension.id">
                  <td>{{ dimension.name }}</td>
                  <td class="numeric">{{ dimension.weight }}%</td>
                  <td>{{ dimension.description || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <template v-else>
          <p>
            尚未开始评分，当前选择：
            <strong>{{
              store.templateOptions().find((item) => item.id === requirement?.templateId)?.name ??
              '未选择模板'
            }}</strong>
          </p>
          <p class="muted">开始评分后会把模板当前版本固化为快照。</p>
        </template>
      </section>

      <section class="panel" aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">关键时间</h2>
        <dl class="description-grid description-grid--single">
          <div><dt>创建时间</dt><dd>{{ formatDateTime(requirement.createdAt) }}</dd></div>
          <div><dt>更新时间</dt><dd>{{ formatDateTime(requirement.updatedAt) }}</dd></div>
          <div><dt>提交复核</dt><dd>{{ formatDateTime(requirement.submittedAt) }}</dd></div>
          <div><dt>复核时间</dt><dd>{{ formatDateTime(requirement.reviewedAt) }}</dd></div>
          <div v-if="requirement.lastReturnedAt">
            <dt>最近退回</dt><dd>{{ formatDateTime(requirement.lastReturnedAt) }}</dd>
          </div>
        </dl>
      </section>
    </div>

    <section class="panel" aria-labelledby="suppliers-heading">
      <h2 id="suppliers-heading">供应商与评分进度</h2>
      <p class="muted">
        已完成评分的供应商：{{ completedCount }}/{{ requirement.suppliers.length }}。
        开始评分后供应商名单锁定。
      </p>
      <div v-if="requirement.suppliers.length === 0" class="inline-empty">
        尚未添加供应商/投标方案。
      </div>
      <template v-else>
        <p class="table-hint">表格可左右滑动查看完整供应商信息。</p>
        <div class="table-scroll" tabindex="0" aria-label="供应商评分进度表，可横向滚动">
        <table class="data-table">
          <caption class="sr-only">供应商评分进度</caption>
          <thead>
            <tr>
              <th scope="col">供应商 / 投标方案</th>
              <th scope="col" class="numeric">报价</th>
              <th scope="col">评分进度</th>
              <th scope="col" class="numeric">加权总分</th>
              <th scope="col">总体评语</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="supplier in requirement.suppliers" :key="supplier.id">
              <td><strong>{{ supplier.name }}</strong></td>
              <td class="numeric">
                {{ supplier.quoteAmount != null ? formatMoney(supplier.quoteAmount) : '—' }}
              </td>
              <td>{{ supplierProgress(supplier.id) }}</td>
              <td class="numeric total-cell">{{ supplierTotal(supplier.id) }}</td>
              <td>{{ supplier.comment || '未填写' }}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </template>
    </section>

    <section
      v-if="requirement.status !== 'draft' && ranking"
      class="panel"
      aria-labelledby="ranking-heading"
    >
      <h2 id="ranking-heading">{{ rankingLabel() }}</h2>
      <RankingTable :requirement="requirement" caption="需求详情中的评分排名" />
      <div class="panel__actions">
        <RouterLink
          class="btn btn--ghost"
          :to="`/requirements/${requirement.id}/result`"
        >
          查看完整结果与排名
        </RouterLink>
      </div>
    </section>

    <section
      v-if="requirement.reviewComment || requirement.reviewedAt"
      class="panel"
      aria-labelledby="review-heading"
    >
      <h2 id="review-heading">复核信息</h2>
      <dl class="description-grid description-grid--single">
        <div><dt>复核人</dt><dd>{{ requirement.reviewedBy ? ROLE_LABELS[requirement.reviewedBy] : '—' }}</dd></div>
        <div><dt>复核时间</dt><dd>{{ formatDateTime(requirement.reviewedAt) }}</dd></div>
        <div><dt>复核意见</dt><dd class="long-text">{{ requirement.reviewComment || '—' }}</dd></div>
        <div v-if="requirement.lastReturnReason">
          <dt>最近退回原因</dt>
          <dd class="long-text">{{ requirement.lastReturnReason }}</dd>
        </div>
      </dl>
    </section>

    <p class="page-note">
      时间显示为浏览器本地时区；金额单位为人民币元。当前角色：
      <strong>{{ ROLE_LABELS[store.state.role] }}</strong>。
      <span v-if="!can('editTemplates', store.state.role)">审核人只能查看模板。</span>
    </p>
  </div>
</template>
