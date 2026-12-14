<script setup lang="ts">
import { nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import SkipLink from './components/SkipLink.vue'
import StorageBanner from './components/StorageBanner.vue'
import ToastRegion from './components/ToastRegion.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'

const route = useRoute()

watch(
  () => route.fullPath,
  async () => {
    await nextTick()
    const heading = document.querySelector<HTMLElement>('#main-content h1')
    heading?.focus()
    window.scrollTo({ top: 0, behavior: 'auto' })
  },
)
</script>

<template>
  <SkipLink />
  <AppHeader />
  <StorageBanner />
  <main id="main-content" class="app-main" tabindex="-1">
    <RouterView />
  </main>
  <footer class="app-footer">
    <p>
      纯前端演示 · 数据仅保存在本机浏览器 · 角色切换不是真实鉴权 ·
      <span>一期不连接任何业务后端</span>
    </p>
  </footer>
  <ToastRegion />
  <ConfirmDialog />
</template>
