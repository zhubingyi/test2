<script setup lang="ts">
import { computed } from 'vue'
import type { TemplateDimension } from '../types/models'
import { charLength } from '../domain/format'

const props = withDefaults(
  defineProps<{
    dimension: TemplateDimension
    modelValue: string
    error?: string
    weightedText: string
    readonly?: boolean
    inputId: string
  }>(),
  { error: '', readonly: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  adjust: [delta: number]
}>()

const errorId = computed(() => `error-${props.inputId}`)
const descriptionLength = computed(() => charLength(props.dimension.description ?? ''))

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="score-card" :class="{ 'score-card--error': Boolean(error), 'score-card--readonly': readonly }">
    <div class="score-card__header">
      <label v-if="!readonly" :for="inputId" class="score-card__label">
        {{ dimension.name }}
      </label>
      <span v-else class="score-card__label">{{ dimension.name }}</span>
      <span class="score-card__weight">权重 {{ dimension.weight }}%</span>
    </div>
    <p v-if="dimension.description" class="score-card__description">
      {{ dimension.description }}
      <span class="sr-only">（{{ descriptionLength }} 字）</span>
    </p>
    <div v-if="readonly" class="score-card__readonly-row">
      <span class="score-card__readonly-value">{{ modelValue === '' ? '未评分' : modelValue }}</span>
      <span class="score-card__weighted">加权得分 {{ weightedText }}</span>
    </div>
    <div v-else class="score-card__input-row">
      <input
        :id="inputId"
        :value="modelValue"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        class="score-card__input"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? errorId : undefined"
        :aria-label="`${dimension.name}得分，0 到 100 的整数`"
        @input="onInput"
        @keydown.up.prevent="emit('adjust', 1)"
        @keydown.down.prevent="emit('adjust', -1)"
      />
      <span class="score-card__weighted">加权得分 {{ weightedText }}</span>
    </div>
    <p v-if="error" :id="errorId" class="field-error">{{ error }}</p>
    <p class="score-card__hint">0–100 的整数；可用上下方向键微调。</p>
  </div>
</template>
