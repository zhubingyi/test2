<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '../stores/app'

const store = useAppStore()
const message = computed(() => store.state.persistWarning ?? store.state.warning)
</script>

<template>
  <div v-if="message" class="storage-banner" role="alert">
    <p>
      <strong>数据提示：</strong>{{ message }}
    </p>
    <button type="button" class="btn btn--ghost btn--small" @click="store.dismissWarnings()">
      知道了
    </button>
  </div>
</template>
