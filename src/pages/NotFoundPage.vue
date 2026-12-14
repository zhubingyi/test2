<script setup lang="ts">
import { useDocumentTitle } from '../composables/useDocumentTitle'

useDocumentTitle(() => '页面不存在')
</script>

<template>
  <div class="page">
    <section class="panel empty-state">
      <p class="page-header__eyebrow">404</p>
      <h1 tabindex="-1">页面不存在</h1>
      <p>你访问的页面不存在，可能是链接有误或页面已移动。</p>
      <div class="empty-state__actions">
        <RouterLink class="btn btn--primary" to="/requirements">返回采购需求列表</RouterLink>
        <RouterLink class="btn btn--ghost" to="/templates">前往模板配置</RouterLink>
      </div>
    </section>
  </div>
</template>
