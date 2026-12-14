<script setup lang="ts">
import { ref } from 'vue'
import type { FieldErrors } from '../types/models'

const props = withDefaults(
  defineProps<{
    errors: FieldErrors
    fieldIdFor?: (key: string) => string
  }>(),
  {
    fieldIdFor: (key: string) => `field-${key}`,
  },
)

const summary = ref<HTMLElement | null>(null)
const items = () => Object.entries(props.errors)

function focusField(key: string): void {
  const id = props.fieldIdFor(key)
  const element = document.getElementById(id)
  if (element instanceof HTMLElement) {
    element.focus()
    element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
}

function focus(): void {
  summary.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <div v-if="Object.keys(errors).length > 0" class="error-summary" role="alert">
    <h2 ref="summary" tabindex="-1" class="error-summary__title">请修正以下问题</h2>
    <ul>
      <li v-for="[key, message] in items()" :key="key">
        <a :href="`#${fieldIdFor(key)}`" @click.prevent="focusField(key)">{{ message }}</a>
      </li>
    </ul>
  </div>
</template>
