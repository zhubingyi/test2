<script setup lang="ts">
import BaseDialog from './BaseDialog.vue'
import { resolveConfirm, useConfirm } from '../composables/useConfirm'

const { state, resolveConfirm: resolve } = useConfirm()

function cancel(): void {
  resolve(false)
}

function accept(): void {
  resolve(true)
}
</script>

<template>
  <BaseDialog
    :open="state.open"
    :title="state.title"
    :description="state.message"
    size="sm"
    @close="cancel"
  >
    <p v-if="state.detail" class="dialog__detail">{{ state.detail }}</p>
    <template #footer>
      <button type="button" class="btn btn--ghost" data-autofocus @click="cancel">
        {{ state.cancelText }}
      </button>
      <button
        type="button"
        class="btn"
        :class="state.danger ? 'btn--danger' : 'btn--primary'"
        @click="accept"
      >
        {{ state.confirmText }}
      </button>
    </template>
  </BaseDialog>
</template>
