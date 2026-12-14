<script setup lang="ts">
import { computed } from 'vue'
import type { RequirementStatus } from '../types/models'
import { STATUS_LABELS } from '../domain/labels'

const props = defineProps<{ status: RequirementStatus }>()
const label = computed(() => STATUS_LABELS[props.status])
</script>

<template>
  <span class="status-badge" :class="`status-badge--${status}`">
    <span class="status-badge__dot" aria-hidden="true"></span>
    <span>{{ label }}</span>
  </span>
</template>
