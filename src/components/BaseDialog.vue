<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useFocusTrap } from '../composables/useFocusTrap'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    size?: 'sm' | 'md' | 'lg'
    closeLabel?: string
  }>(),
  { description: '', size: 'md', closeLabel: '关闭对话框' },
)

const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
const openRef = ref(props.open)
const titleId = useId()
const descriptionId = useId()

watch(
  () => props.open,
  (open) => {
    openRef.value = open
    if (typeof document !== 'undefined') {
      document.body.style.overflow = open ? 'hidden' : ''
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

useFocusTrap(panel, openRef, () => emit('close'))

async function close(): Promise<void> {
  emit('close')
  await nextTick()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="dialog-backdrop" @click.self="close">
      <div
        ref="panel"
        class="dialog"
        :class="`dialog--${size}`"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="description ? descriptionId : undefined"
      >
        <header class="dialog__header">
          <h2 :id="titleId" class="dialog__title">{{ title }}</h2>
          <button
            type="button"
            class="icon-button"
            :aria-label="closeLabel"
            @click="close"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <p v-if="description" :id="descriptionId" class="dialog__description">
          {{ description }}
        </p>
        <div class="dialog__body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="dialog__footer">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
