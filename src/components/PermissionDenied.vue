<script setup lang="ts">
import { onMounted, ref } from 'vue'

defineProps<{
  title?: string
  reason: string
}>()

const heading = ref<HTMLElement | null>(null)
onMounted(() => heading.value?.focus())
</script>

<template>
  <section class="panel permission-denied">
    <h1 ref="heading" tabindex="-1">{{ title ?? '无权限访问' }}</h1>
    <p class="permission-denied__reason">{{ reason }}</p>
    <p class="muted">
      提示：当前角色切换仅用于前端演示，不构成真实安全隔离。你可以切换角色后重试。
    </p>
    <div class="permission-denied__actions">
      <slot />
    </div>
  </section>
</template>
