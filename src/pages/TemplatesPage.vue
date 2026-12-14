<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Template } from '../types/models'
import { formatDateTime } from '../domain/format'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { notifyStored, pushToast } from '../composables/useToast'
import { confirmAction } from '../composables/useConfirm'
import BaseDialog from '../components/BaseDialog.vue'

interface TemplateRow {
  template: Template
  name: string
  version: number
  dimensions: { id: string; name: string; weight: number; description?: string }[]
  weightTotal: number
  referenceCount: number
}

const store = useAppStore()
const router = useRouter()
useDocumentTitle(() => '评分模板配置')

const isReviewer = computed(() => store.state.role === 'reviewer')
const rows = computed<TemplateRow[]>(() =>
  store.state.data.templates.map((template) => {
    const version = store.currentTemplateVersion(template)
    const dimensions = version?.dimensions ?? []
    return {
      template,
      name: version?.name ?? template.id,
      version: template.currentVersion,
      dimensions,
      weightTotal: dimensions.reduce((sum, dimension) => sum + dimension.weight, 0),
      referenceCount: store.templateReferenceCount(template.id),
    }
  }),
)

const selectedId = ref<string | null>(null)
const detailOpen = computed(() => selectedId.value !== null)
const selected = computed(() =>
  rows.value.find((row) => row.template.id === selectedId.value),
)

function openDetail(template: Template): void {
  selectedId.value = template.id
}

function closeDetail(): void {
  selectedId.value = null
}

function edit(template: Template): void {
  router.push(`/templates/${template.id}/edit`)
}

function copy(template: Template): void {
  router.push({ path: '/templates/new', query: { copyFrom: template.id } })
}

async function resetDefault(row: TemplateRow): Promise<void> {
  const confirmed = await confirmAction({
    title: '重置内置默认模板？',
    message: '将把默认模板维度与权重恢复为 价格 30 / 资质 25 / 交付能力 25 / 服务 20。',
    detail: `将生成新版本 v${row.version + 1}；已开始评分的需求仍使用各自快照，不回算。`,
    confirmText: '重置默认模板',
    danger: true,
  })
  if (!confirmed) return
  const result = store.resetDefaultTemplate(row.template.id)
  if (!result.ok) {
    pushToast(result.message, 'error')
    return
  }
  notifyStored(`默认模板已重置为 v${result.value.template.currentVersion}`, result.persisted)
}

async function remove(row: TemplateRow): Promise<void> {
  if (row.template.isDefault) {
    pushToast('内置默认模板不可删除', 'error')
    return
  }
  if (row.referenceCount > 0) {
    pushToast(`该模板被 ${row.referenceCount} 个需求引用，不能删除`, 'error')
    return
  }
  const confirmed = await confirmAction({
    title: '删除评分模板？',
    message: `将删除模板“${row.name}”（v${row.version}）及其历史版本。`,
    detail: '删除后不可恢复；未被引用的模板才能删除。',
    confirmText: '删除模板',
    danger: true,
  })
  if (!confirmed) return
  const result = store.deleteTemplate(row.template.id)
  if (!result.ok) {
    pushToast(result.message, 'error')
    return
  }
  if (selectedId.value === row.template.id) closeDetail()
  notifyStored('评分模板已删除', result.persisted)
}
</script>

<template>
  <div class="page">
    <header class="page-header">
      <div>
        <h1 tabindex="-1">评分模板配置</h1>
        <p class="page-header__subtitle">
          维度与权重合计必须为 100%。模板保存后按版本管理；已开始评分的需求使用开始时的模板快照，不受后续修改影响。
        </p>
      </div>
      <RouterLink
        v-if="!isReviewer"
        class="btn btn--primary"
        to="/templates/new"
      >
        新建模板
      </RouterLink>
    </header>

    <div v-if="isReviewer" class="banner banner--info" role="status">
      <strong>审核人只读：</strong>你可以查看模板与版本历史，但不能新建、编辑、复制、重置或删除模板。
    </div>

    <section class="panel" aria-labelledby="template-list-heading">
      <h2 id="template-list-heading">模板列表</h2>
      <p class="table-hint">表格可左右滑动查看完整列。</p>
      <div class="table-scroll" tabindex="0" aria-label="评分模板表格，可横向滚动">
        <table class="data-table">
          <caption class="sr-only">评分模板列表，共 {{ rows.length }} 个</caption>
          <thead>
            <tr>
              <th scope="col">模板名称</th>
              <th scope="col">类型</th>
              <th scope="col" class="numeric">当前版本</th>
              <th scope="col" class="numeric">维度数</th>
              <th scope="col" class="numeric">权重合计</th>
              <th scope="col" class="numeric">引用需求</th>
              <th scope="col">最近更新</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.template.id">
              <td>
                <strong>{{ row.name }}</strong>
                <span class="cell-sub">
                  {{ row.dimensions.map((dimension) => `${dimension.name} ${dimension.weight}%`).join(' · ') }}
                </span>
              </td>
              <td>
                <span v-if="row.template.isDefault" class="badge badge--default">内置默认</span>
                <span v-else class="badge">自定义</span>
              </td>
              <td class="numeric">v{{ row.version }}</td>
              <td class="numeric">{{ row.dimensions.length }}</td>
              <td class="numeric">
                <span :class="{ 'text-danger': row.weightTotal !== 100 }">{{ row.weightTotal }}%</span>
              </td>
              <td class="numeric">{{ row.referenceCount }}</td>
              <td class="nowrap">{{ formatDateTime(row.template.updatedAt) }}</td>
              <td>
                <div class="table-actions">
                  <button type="button" class="btn btn--ghost btn--small" @click="openDetail(row.template)">
                    查看
                  </button>
                  <template v-if="!isReviewer">
                    <button type="button" class="btn btn--ghost btn--small" @click="edit(row.template)">
                      编辑
                    </button>
                    <button type="button" class="btn btn--ghost btn--small" @click="copy(row.template)">
                      复制
                    </button>
                    <button
                      v-if="row.template.isDefault"
                      type="button"
                      class="btn btn--ghost btn--small"
                      @click="resetDefault(row)"
                    >
                      重置默认
                    </button>
                    <button
                      v-if="!row.template.isDefault"
                      type="button"
                      class="btn btn--danger btn--small"
                      :disabled="row.referenceCount > 0"
                      :title="row.referenceCount > 0 ? `被 ${row.referenceCount} 个需求引用，不能删除` : undefined"
                      @click="remove(row)"
                    >
                      删除
                    </button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p class="page-note">
      模板被草稿选择或已被评分需求引用时不可删除。重置默认模板会生成新版本，已固化的评分表不受影响。
    </p>

    <BaseDialog
      :open="detailOpen"
      :title="selected ? `模板详情 · ${selected.name}` : '模板详情'"
      size="lg"
      @close="closeDetail"
    >
      <template v-if="selected">
        <p>
          <span v-if="selected.template.isDefault" class="badge badge--default">内置默认</span>
          <span v-else class="badge">自定义</span>
          当前版本 v{{ selected.version }} · 权重合计 {{ selected.weightTotal }}% ·
          被 {{ selected.referenceCount }} 个需求引用
        </p>
        <p class="table-hint">表格可左右滑动查看完整维度。</p>
        <div class="table-scroll" tabindex="0" aria-label="模板维度详情，可横向滚动">
          <table class="data-table">
            <caption class="sr-only">{{ selected.name }} 当前版本维度</caption>
            <thead>
              <tr>
                <th scope="col">维度</th>
                <th scope="col" class="numeric">权重</th>
                <th scope="col">评分口径</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="dimension in selected.dimensions" :key="dimension.id">
                <td>{{ dimension.name }}</td>
                <td class="numeric">{{ dimension.weight }}%</td>
                <td>{{ dimension.description || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3>版本历史</h3>
        <ul class="version-list">
          <li v-for="version in selected.template.versions" :key="version.version">
            <strong>v{{ version.version }}</strong>
            <span>{{ version.name }}</span>
            <span class="muted">
              {{ version.dimensions.length }} 个维度 · 权重合计
              {{ version.dimensions.reduce((sum, dimension) => sum + dimension.weight, 0) }}% ·
              {{ formatDateTime(version.createdAt) }}
            </span>
            <span v-if="version.version === selected.template.currentVersion" class="badge">
              当前版本
            </span>
          </li>
        </ul>
      </template>
      <template #footer>
        <button type="button" class="btn btn--primary" @click="closeDetail">关闭</button>
      </template>
    </BaseDialog>
  </div>
</template>
