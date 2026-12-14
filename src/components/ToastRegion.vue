<script setup lang="ts">
import { useToast } from '../composables/useToast'

const { toasts, removeToast } = useToast()
</script>

<template>
  <div class="toast-region" aria-live="polite" aria-atomic="false">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="toast"
      :class="`toast--${toast.type}`"
      :role="toast.type === 'error' ? 'alert' : 'status'"
    >
      <span class="toast__message">{{ toast.message }}</span>
      <button
        v-if="toast.closable"
        type="button"
        class="toast__close"
        aria-label="关闭提示"
        @click="removeToast(toast.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>
