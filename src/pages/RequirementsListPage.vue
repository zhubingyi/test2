<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Category, Requirement, RequirementStatus } from '../types/models'
import {
  CATEGORY_OPTIONS,
  METHOD_LABELS,
  STATUS_OPTIONS,
  categoryLabel,
} from '../domain/labels'
import { formatDateTime, formatMoney } from '../domain/format'
import { actionDisabledReason } from '../domain/permissions'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { useMediaQuery } from '../composables/useMediaQuery'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import { exportRequirementExcel } from '../export/download'
import { supplierCompletion } from '../domain/scoring'
import StatusBadge from '../components/StatusBadge.vue'
import EmptyState from '../components/EmptyState.vue'

const store = useAppStore()
const router = useRouter()
useDocumentTitle(() => '采购需求')
const isMobile = useMediaQuery('(max-width: 767px)')

const searchInput = ref('')
const search = ref('')
const statusFilter = ref<'all' | RequirementStatus>('all')
const categoryFilter = ref<'all' | Category>('all')
const sortKey = ref<'updatedAt' | 'budget'>('updatedAt')
const sortDirection = ref<'asc' | 'desc'>('desc')
const exportingId = ref<string | null>(null)
const actionBusyId = ref<string | null>(null)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

watch(searchInput, (value) => {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    search.value = value
  }, 200)
})

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
})

const keyword = computed(() => search.value.trim().toLocaleLowerCase('zh-CN'))

const filteredRequirements = computed<Requirement[]>(() => {
  const list = store.state.data.requirements.filter((requirement) => {
    if (statusFilter.value !== 'all' && requirement.status !== statusFilter.value) return false
    if (categoryFilter.value !== 'all' && requirement.category !== categoryFilter.value) return false
    if (!keyword.value) return true
    const haystack = [
      requirement.code,
      requirement.name,
      requirement.department,
      requirement.owner,
      ...requirement.suppliers.map((supplier) => supplier.name),
    ]
      .join(' ')
      .toLocaleLowerCase('zh-CN')
    return haystack.includes(keyword.value)
  })

  return [...list].sort((a, b) => {
    let comparison = 0
    if (sortKey.value === 'budget') {
      comparison = a.budget - b.budget
    } else {
      comparison = Date.parse(a.updatedAt) - Date.parse(b.updatedAt)
    }
    if (comparison === 0) comparison = a.id.localeCompare(b.id)
    return sortDirection.value === 'asc' ? comparison : -comparison
  })
})

const hasAnyRequirement = computed(() => store.state.data.requirements.length > 0)
const isFiltering = computed(
  () => search.value.trim() !== '' || statusFilter.value !== 'all' || categoryFilter.value !== 'all',
)

function ariaSort(key: 'updatedAt' | 'budget'): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none'
  return sortDirection.value === 'asc' ? 'ascending' : 'descending'
}

function toggleSort(key: 'updatedAt' | 'budget'): void {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDirection.value = key === 'budget' ? 'desc' : 'desc'
  }
}

function resetFilters(): void {
  searchInput.value = ''
  search.value = ''
  statusFilter.value = 'all'
  categoryFilter.value = 'all'
  sortKey.value = 'updatedAt'
  sortDirection.value = 'desc'
}

function goDetail(requirement: Requirement): void {
  router.push(`/requirements/${requirement.id}`)
}

function progressText(requirement: Requirement): string {
  const dimensions = requirement.templateSnapshot?.dimensions ?? []
  if (dimensions.length === 0) return requirement.suppliers.length === 0 ? '—' : '未开始'
  const completed = requirement.suppliers.filter(
    (supplier) => supplierCompletion(supplier, dimensions).complete,
  ).length
  return `${completed}/${requirement.suppliers.length}`
}

function disabledReason(action: Parameters<typeof actionDisabledReason>[0], requirement: Requirement) {
  return actionDisabledReason(action, store.state.role, requirement)
}

function actionAria(
  action: Parameters<typeof actionDisabledReason>[0],
  label: string,
  requirement: Requirement,
): string {
  const reason = disabledReason(action, requirement)
  return reason ? `${label}（不可用：${reason}）` : `${label} ${requirement.name}`
}

async function startScoring(requirement: Requirement): Promise<void> {
  const reason = disabledReason('startScoring', requirement)
  if (reason) {
    pushToast(reason, 'error')
    return
  }
  actionBusyId.value = requirement.id
  try {
    const result = store.startScoring(requirement.id)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    notifyStored('已开始评分，模板版本已固化', result.persisted)
    await router.push(`/requirements/${requirement.id}/score`)
  } finally {
    actionBusyId.value = null
  }
}

async function submitReview(requirement: Requirement): Promise<void> {
  const reason = disabledReason('submitReview', requirement)
  if (reason) {
    pushToast(reason, 'error')
    return
  }
  const confirmed = await confirmAction({
    title: '提交复核？',
    message: `将把“${requirement.name}”的 ${requirement.suppliers.length} 家供应商评分提交给审核人复核。`,
    detail: `模板：${requirement.templateSnapshot?.name ?? '—'} v${requirement.templateSnapshot?.version ?? '—'}。提交后采购专员对该需求只读，需审核人退回后才能修改。`,
    confirmText: '提交复核',
  })
  if (!confirmed) return
  actionBusyId.value = requirement.id
  try {
    const result = store.submitReview(requirement.id)
    if (!result.ok) {
      pushToast(result.message, 'error')
      return
    }
    notifyStored('已提交复核，等待审核人处理', result.persisted)
    await router.push(`/requirements/${requirement.id}/result`)
  } finally {
    actionBusyId.value = null
  }
}

async function removeRequirement(requirement: Requirement): Promise<void> {
  const reason = disabledReason('deleteRequirement', requirement)
  if (reason) {
    pushToast(reason, 'error')
    return
  }
  const confirmed = await confirmAction({
    title: '删除采购需求？',
    message: `将删除“${requirement.name}”（${requirement.code}）及其全部供应商评分。`,
    detail: '删除后不可恢复，需求编号不会被回收。',
    confirmText: '删除需求',
    danger: true,
  })
  if (!confirmed) return
  const result = store.deleteRequirement(requirement.id)
  if (!result.ok) {
    pushToast(result.message, 'error')
    return
  }
  notifyStored('采购需求已删除', result.persisted)
}

async function exportExcel(requirement: Requirement): Promise<void> {
  const reason = disabledReason('exportExcel', requirement)
  if (reason) {
    pushToast(reason, 'error')
    return
  }
  exportingId.value = requirement.id
  try {
    const fileName = await exportRequirementExcel(requirement, store.state.role)
    pushToast(`已导出 ${fileName}`)
  } catch (error) {
    pushToast(error instanceof Error ? error.message : '导出失败', 'error')
  } finally {
    exportingId.value = null
  }
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 tabindex="-1">采购需求</h1>
        <p class="page-header__subtitle">
          录入采购需求、按模板评分、复核排名并导出 Excel。当前共
          {{ store.state.data.requirements.length }} 条需求。
        </p>
      </div>
      <RouterLink
        v-if="store.state.role === 'buyer'"
        class="btn btn--primary"
        to="/requirements/new"
      >
        新建需求
      </RouterLink>
    </header>

    <section class="panel filters" aria-labelledby="filter-heading">
      <h2 id="filter-heading" class="sr-only">搜索与筛选</h2>
      <div class="filters__row">
        <div class="field filters__search">
          <label for="requirement-search">搜索需求</label>
          <input
            id="requirement-search"
            v-model="searchInput"
            type="search"
            autocomplete="off"
            placeholder="编号、名称、部门、负责人或供应商"
          />
        </div>
        <div class="field">
          <label for="status-filter">状态</label>
          <select id="status-filter" v-model="statusFilter">
            <option value="all">全部</option>
            <option v-for="[value, label] in STATUS_OPTIONS" :key="value" :value="value">
              {{ label }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="category-filter">采购类别</label>
          <select id="category-filter" v-model="categoryFilter">
            <option value="all">全部</option>
            <option v-for="[value, label] in CATEGORY_OPTIONS" :key="value" :value="value">
              {{ label }}
            </option>
          </select>
        </div>
        <div class="filters__actions">
          <button type="button" class="btn btn--ghost" @click="resetFilters">重置</button>
        </div>
      </div>
      <p class="filters__summary" aria-live="polite">
        共 <strong>{{ filteredRequirements.length }}</strong> 条
        <span v-if="isFiltering">（已应用搜索/筛选条件）</span>
      </p>
    </section>

    <template v-if="filteredRequirements.length > 0">
      <div v-if="isMobile" class="card-list">
        <article
          v-for="requirement in filteredRequirements"
          :key="requirement.id"
          class="requirement-card"
        >
          <header class="requirement-card__header">
            <RouterLink :to="`/requirements/${requirement.id}`" class="requirement-card__title">
              {{ requirement.name }}
            </RouterLink>
            <StatusBadge :status="requirement.status" />
          </header>
          <p class="requirement-card__code">{{ requirement.code }}</p>
          <dl class="description-grid">
            <div><dt>部门</dt><dd>{{ requirement.department }}</dd></div>
            <div><dt>类别</dt><dd>{{ categoryLabel(requirement.category) }}</dd></div>
            <div><dt>预算</dt><dd class="numeric">{{ formatMoney(requirement.budget) }}</dd></div>
            <div><dt>采购方式</dt><dd>{{ METHOD_LABELS[requirement.method] }}</dd></div>
            <div><dt>供应商</dt><dd>{{ requirement.suppliers.length }} 家</dd></div>
            <div><dt>评分进度</dt><dd>{{ progressText(requirement) }}</dd></div>
            <div class="description-grid__wide">
              <dt>更新时间</dt><dd>{{ formatDateTime(requirement.updatedAt) }}</dd>
            </div>
          </dl>
          <div class="requirement-card__actions">
            <RouterLink class="btn btn--ghost btn--small" :to="`/requirements/${requirement.id}`">
              查看
            </RouterLink>
            <template v-if="store.state.role === 'buyer' && requirement.status === 'draft'">
              <RouterLink
                class="btn btn--ghost btn--small"
                :to="`/requirements/${requirement.id}/edit`"
              >
                编辑
              </RouterLink>
              <button
                type="button"
                class="btn btn--primary btn--small"
                :disabled="Boolean(disabledReason('startScoring', requirement))"
                :title="disabledReason('startScoring', requirement) ?? undefined"
                :aria-label="actionAria('startScoring', '开始评分', requirement)"
                @click="startScoring(requirement)"
              >
                开始评分
              </button>
              <button
                type="button"
                class="btn btn--danger btn--small"
                @click="removeRequirement(requirement)"
              >
                删除
              </button>
            </template>
            <template
              v-else-if="store.state.role === 'buyer' && requirement.status === 'scoring'"
            >
              <RouterLink
                class="btn btn--primary btn--small"
                :to="`/requirements/${requirement.id}/score`"
              >
                继续评分
              </RouterLink>
              <RouterLink
                class="btn btn--ghost btn--small"
                :to="`/requirements/${requirement.id}/result`"
              >
                查看结果
              </RouterLink>
              <button
                type="button"
                class="btn btn--ghost btn--small"
                :disabled="Boolean(disabledReason('submitReview', requirement))"
                :title="disabledReason('submitReview', requirement) ?? undefined"
                :aria-label="actionAria('submitReview', '提交复核', requirement)"
                @click="submitReview(requirement)"
              >
                提交复核
              </button>
            </template>
            <template
              v-else-if="store.state.role === 'reviewer' && requirement.status === 'pending_review'"
            >
              <RouterLink
                class="btn btn--primary btn--small"
                :to="`/requirements/${requirement.id}/score`"
              >
                复核评分
              </RouterLink>
              <RouterLink
                class="btn btn--ghost btn--small"
                :to="`/requirements/${requirement.id}/result`"
              >
                查看结果
              </RouterLink>
            </template>
            <template v-else-if="requirement.status === 'completed'">
              <RouterLink
                class="btn btn--ghost btn--small"
                :to="`/requirements/${requirement.id}/result`"
              >
                查看结果
              </RouterLink>
              <button
                type="button"
                class="btn btn--primary btn--small"
                :disabled="exportingId === requirement.id"
                :aria-label="actionAria('exportExcel', '导出 Excel', requirement)"
                @click="exportExcel(requirement)"
              >
                {{ exportingId === requirement.id ? '导出中…' : '导出 Excel' }}
              </button>
            </template>
            <RouterLink
              v-else-if="requirement.status !== 'draft'"
              class="btn btn--ghost btn--small"
              :to="`/requirements/${requirement.id}/result`"
            >
              查看结果
            </RouterLink>
          </div>
        </article>
      </div>

      <div v-else>
        <p class="table-hint">表格可左右滑动查看完整列。</p>
        <div class="table-scroll" tabindex="0" aria-label="采购需求表格，可横向滚动">
        <table class="data-table">
          <caption class="sr-only">采购需求列表，共 {{ filteredRequirements.length }} 条</caption>
          <thead>
            <tr>
              <th scope="col">需求编号</th>
              <th scope="col">需求名称</th>
              <th scope="col">采购部门</th>
              <th scope="col">类别</th>
              <th scope="col" :aria-sort="ariaSort('budget')">
                <button type="button" class="th-sort" @click="toggleSort('budget')">
                  预算金额
                  <span aria-hidden="true">{{ ariaSort('budget') === 'ascending' ? '▲' : ariaSort('budget') === 'descending' ? '▼' : '↕' }}</span>
                </button>
              </th>
              <th scope="col">采购方式</th>
              <th scope="col">状态</th>
              <th scope="col">供应商</th>
              <th scope="col">评分进度</th>
              <th scope="col" :aria-sort="ariaSort('updatedAt')">
                <button type="button" class="th-sort" @click="toggleSort('updatedAt')">
                  更新时间
                  <span aria-hidden="true">{{ ariaSort('updatedAt') === 'ascending' ? '▲' : ariaSort('updatedAt') === 'descending' ? '▼' : '↕' }}</span>
                </button>
              </th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="requirement in filteredRequirements"
              :key="requirement.id"
              class="data-table__row"
              @click="goDetail(requirement)"
            >
              <td>
                <RouterLink
                  class="table-link"
                  :to="`/requirements/${requirement.id}`"
                  @click.stop
                >
                  {{ requirement.code }}
                </RouterLink>
              </td>
              <td>
                <RouterLink
                  class="table-link table-link--strong"
                  :to="`/requirements/${requirement.id}`"
                  @click.stop
                >
                  {{ requirement.name }}
                </RouterLink>
              </td>
              <td>{{ requirement.department }}</td>
              <td>{{ categoryLabel(requirement.category) }}</td>
              <td class="numeric">{{ formatMoney(requirement.budget) }}</td>
              <td>{{ METHOD_LABELS[requirement.method] }}</td>
              <td><StatusBadge :status="requirement.status" /></td>
              <td class="numeric">{{ requirement.suppliers.length }}</td>
              <td>{{ progressText(requirement) }}</td>
              <td class="nowrap">{{ formatDateTime(requirement.updatedAt) }}</td>
              <td>
                <div class="table-actions" @click.stop>
                  <RouterLink
                    class="btn btn--ghost btn--small"
                    :to="`/requirements/${requirement.id}`"
                  >
                    查看
                  </RouterLink>
                  <template v-if="store.state.role === 'buyer' && requirement.status === 'draft'">
                    <RouterLink
                      class="btn btn--ghost btn--small"
                      :to="`/requirements/${requirement.id}/edit`"
                    >
                      编辑
                    </RouterLink>
                    <button
                      type="button"
                      class="btn btn--primary btn--small"
                      :disabled="Boolean(disabledReason('startScoring', requirement)) || actionBusyId === requirement.id"
                      :title="disabledReason('startScoring', requirement) ?? undefined"
                      :aria-label="actionAria('startScoring', '开始评分', requirement)"
                      @click="startScoring(requirement)"
                    >
                      开始评分
                    </button>
                    <button
                      type="button"
                      class="btn btn--danger btn--small"
                      @click="removeRequirement(requirement)"
                    >
                      删除
                    </button>
                  </template>
                  <template
                    v-else-if="store.state.role === 'buyer' && requirement.status === 'scoring'"
                  >
                    <RouterLink
                      class="btn btn--primary btn--small"
                      :to="`/requirements/${requirement.id}/score`"
                    >
                      继续评分
                    </RouterLink>
                    <RouterLink
                      class="btn btn--ghost btn--small"
                      :to="`/requirements/${requirement.id}/result`"
                    >
                      查看结果
                    </RouterLink>
                    <button
                      type="button"
                      class="btn btn--ghost btn--small"
                      :disabled="Boolean(disabledReason('submitReview', requirement)) || actionBusyId === requirement.id"
                      :title="disabledReason('submitReview', requirement) ?? undefined"
                      :aria-label="actionAria('submitReview', '提交复核', requirement)"
                      @click="submitReview(requirement)"
                    >
                      提交复核
                    </button>
                  </template>
                  <template
                    v-else-if="store.state.role === 'reviewer' && requirement.status === 'pending_review'"
                  >
                    <RouterLink
                      class="btn btn--primary btn--small"
                      :to="`/requirements/${requirement.id}/score`"
                    >
                      复核评分
                    </RouterLink>
                    <RouterLink
                      class="btn btn--ghost btn--small"
                      :to="`/requirements/${requirement.id}/result`"
                    >
                      查看结果
                    </RouterLink>
                  </template>
                  <template v-else-if="requirement.status === 'completed'">
                    <RouterLink
                      class="btn btn--ghost btn--small"
                      :to="`/requirements/${requirement.id}/result`"
                    >
                      查看结果
                    </RouterLink>
                    <button
                      type="button"
                      class="btn btn--primary btn--small"
                      :disabled="exportingId === requirement.id"
                      :aria-label="actionAria('exportExcel', '导出 Excel', requirement)"
                      @click="exportExcel(requirement)"
                    >
                      {{ exportingId === requirement.id ? '导出中…' : '导出 Excel' }}
                    </button>
                  </template>
                  <RouterLink
                    v-else-if="requirement.status !== 'draft'"
                    class="btn btn--ghost btn--small"
                    :to="`/requirements/${requirement.id}/result`"
                  >
                    查看结果
                  </RouterLink>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>
    </template>

    <EmptyState
      v-else-if="!hasAnyRequirement"
      title="暂无采购需求"
      description="当前还没有任何采购需求。采购专员可以新建第一条需求并开始评分。"
    >
      <RouterLink
        v-if="store.state.role === 'buyer'"
        class="btn btn--primary"
        to="/requirements/new"
      >
        新建需求
      </RouterLink>
      <p v-else class="muted">审核人无权新建需求，请切换为采购专员。</p>
    </EmptyState>

    <EmptyState
      v-else
      title="未找到匹配的采购需求"
      description="请调整搜索关键词或筛选条件后重试。"
    >
      <button type="button" class="btn btn--primary" @click="resetFilters">清空筛选</button>
    </EmptyState>

    <p class="page-note">
      <strong>提示：</strong>列表行可点击进入详情；操作按钮不会触发行跳转。状态与评分进度均来自本机
      localStorage。
    </p>
  </div>
</template>
