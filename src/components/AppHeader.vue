<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { ROLE_LABELS } from '../domain/labels'
import type { Role } from '../types/models'
import { pushToast } from '../composables/useToast'
import {
  confirmDiscardChanges,
  hasUnsavedChanges,
  signalDiscardUnsaved,
} from '../composables/useUnsavedChanges'
import HelpDialog from './HelpDialog.vue'

const store = useAppStore()
const helpOpen = ref(false)
const switching = ref(false)

const roles: Role[] = ['buyer', 'reviewer']
const currentRoleLabel = computed(() => ROLE_LABELS[store.state.role])

async function switchRole(role: Role): Promise<void> {
  if (role === store.state.role || switching.value) return
  switching.value = true
  try {
    const wasDirty = hasUnsavedChanges()
    const confirmed = await confirmDiscardChanges(
      '切换角色后，当前页面可能因权限变化而不可用；未保存的修改将被丢弃。',
      '切换角色并放弃未保存修改？',
    )
    if (!confirmed) return
    if (wasDirty) signalDiscardUnsaved()
    const result = store.setRole(role)
    await nextTick()
    if (result.persisted === false) {
      pushToast('角色已切换，但未能写入本地存储，刷新后将恢复默认角色。', 'error')
    } else {
      pushToast(`已切换为${ROLE_LABELS[role]}`, 'info')
    }
  } finally {
    switching.value = false
  }
}
</script>

<template>
  <header class="app-header">
    <div class="app-header__inner">
      <RouterLink class="brand" to="/requirements" aria-label="采购审核工作台首页">
        <span class="brand__mark" aria-hidden="true">采</span>
        <span class="brand__text">
          <strong>采购审核工作台</strong>
          <small>一期演示 · 纯前端</small>
        </span>
      </RouterLink>

      <nav class="app-nav" aria-label="主导航">
        <RouterLink
          class="app-nav__link"
          to="/requirements"
          :aria-current="
            $route.path === '/requirements' || $route.path.startsWith('/requirements/')
              ? 'page'
              : undefined
          "
        >
          采购需求
        </RouterLink>
        <RouterLink
          class="app-nav__link"
          to="/templates"
          :aria-current="$route.path.startsWith('/templates') ? 'page' : undefined"
        >
          模板配置
        </RouterLink>
      </nav>

      <div class="app-header__actions">
        <div class="role-switch" role="group" aria-label="当前角色（演示，非真实鉴权）">
          <span class="role-switch__label" aria-hidden="true">当前角色</span>
          <button
            v-for="role in roles"
            :key="role"
            type="button"
            class="role-switch__button"
            :class="{ 'is-active': store.state.role === role }"
            :aria-pressed="store.state.role === role"
            @click="switchRole(role)"
          >
            {{ ROLE_LABELS[role] }}
          </button>
        </div>
        <button type="button" class="btn btn--ghost btn--small" @click="helpOpen = true">
          帮助 / 关于
        </button>
      </div>
    </div>
    <p class="app-header__role-note">
      当前角色：<strong>{{ currentRoleLabel }}</strong
      >（仅用于演示界面权限，不是真实登录鉴权）
    </p>
    <HelpDialog :open="helpOpen" @close="helpOpen = false" />
  </header>
</template>
