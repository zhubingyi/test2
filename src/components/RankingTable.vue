<script setup lang="ts">
import { computed } from 'vue'
import type { Requirement } from '../types/models'
import { rankSuppliers } from '../domain/ranking'
import { formatMoney } from '../domain/format'

const props = withDefaults(
  defineProps<{
    requirement: Requirement
    caption?: string
  }>(),
  { caption: '评分排名表' },
)

const dimensions = computed(() => props.requirement.templateSnapshot?.dimensions ?? [])
const ranking = computed(() => rankSuppliers(props.requirement.suppliers, dimensions.value))
</script>

<template>
  <p class="table-hint">表格可左右滑动查看完整评分。</p>
  <div class="table-scroll" tabindex="0" aria-label="评分排名表，可横向滚动">
    <table class="data-table ranking-table">
      <caption class="sr-only">{{ caption }}</caption>
      <thead>
        <tr>
          <th scope="col">排名</th>
          <th scope="col">供应商 / 投标方案</th>
          <th v-for="dimension in dimensions" :key="dimension.id" scope="col" class="numeric">
            {{ dimension.name }}（{{ dimension.weight }}%）
          </th>
          <th scope="col" class="numeric">加权总分</th>
          <th scope="col">总体评语</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in ranking.ranked" :key="entry.supplier.id">
          <td class="numeric rank-cell">{{ entry.rank }}</td>
          <td>
            <strong>{{ entry.supplier.name }}</strong>
            <span v-if="entry.supplier.quoteAmount != null" class="cell-sub">
              报价 {{ formatMoney(entry.supplier.quoteAmount) }}
            </span>
          </td>
          <td v-for="dimension in dimensions" :key="dimension.id" class="numeric">
            {{ entry.supplier.scores[dimension.id] ?? '—' }}
          </td>
          <td class="numeric total-cell">{{ entry.totalText }}</td>
          <td class="comment-cell">{{ entry.supplier.comment || '—' }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="ranking.ranked.length === 0" class="inline-empty">
      暂无完整评分的供应商，无法生成排名。
    </p>
  </div>

  <section v-if="ranking.unranked.length > 0" class="unranked" aria-labelledby="unranked-heading">
    <h3 id="unranked-heading">未完成评分（不参与排名）</h3>
    <ul>
      <li v-for="item in ranking.unranked" :key="item.supplier.id">
        <strong>{{ item.supplier.name }}</strong>
        ：已完成 {{ item.completion.filled }}/{{ item.completion.total }} 项，缺
        {{ item.missing.length }} 项
        <span v-if="item.missing.length > 0" class="muted">
          （{{ item.missing.map((dimension) => dimension.name).join('、') }}）
        </span>
      </li>
    </ul>
  </section>
</template>
