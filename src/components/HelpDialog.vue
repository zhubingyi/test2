<script setup lang="ts">
import { nextTick } from 'vue'
import { useRouter } from 'vue-router'
import BaseDialog from './BaseDialog.vue'
import { useAppStore } from '../stores/app'
import { confirmAction } from '../composables/useConfirm'
import { pushToast } from '../composables/useToast'
import {
  hasUnsavedChanges,
  signalDiscardUnsaved,
} from '../composables/useUnsavedChanges'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const store = useAppStore()
const router = useRouter()

async function requestReset(): Promise<void> {
  emit('close')
  const dirty = hasUnsavedChanges()
  const confirmed = await confirmAction({
    title: dirty ? '重置演示数据并放弃未保存修改？' : '重置演示数据？',
    message:
      '将清除本机所有采购需求、评分、模板修改，并恢复初始演示数据；当前角色会保留。',
    detail: dirty
      ? '当前页面还有未保存的修改。重置会先丢弃这些修改，再恢复初始演示数据；该操作不可撤销。'
      : '该操作不可撤销。若需要保留当前数据，请先导出已完成的评分表或自行记录。',
    confirmText: '重置演示数据',
    danger: true,
  })
  if (!confirmed) return
  // 先让当前页面丢弃草稿并同步 dirty 状态，避免重置后再弹出离开确认。
  if (dirty) {
    signalDiscardUnsaved()
    await nextTick()
  }
  const result = store.resetDemoData()
  if (result.persisted === false) {
    pushToast('演示数据已恢复到内存，但未能写入本地存储，刷新后会再次恢复。', 'error')
  } else {
    pushToast('演示数据已重置')
  }
  await router.push('/requirements')
}
</script>

<template>
  <BaseDialog
    :open="props.open"
    title="帮助 / 关于"
    size="md"
    @close="emit('close')"
  >
    <div class="help-content">
      <section>
        <h3>这是什么？</h3>
        <p>
          采购审核工作台一期演示：录入采购需求、按模板逐项评分、生成排名并导出 Excel
          评分表。全部流程在浏览器本地完成。
        </p>
      </section>
      <section>
        <h3>数据保存在哪里？</h3>
        <p>
          数据仅保存在本机浏览器的 localStorage 中，不会上传到任何服务器。清理浏览器站点数据、
          使用无痕模式或更换浏览器都会导致数据丢失。已完成评分表可通过“导出 Excel”留存。
        </p>
      </section>
      <section>
        <h3>角色切换说明</h3>
        <p>
          采购专员负责录入需求、初评与提交复核；审核人负责复核、退回与确认完成。
          角色切换仅用于演示界面差异，<strong>不是真实登录或安全鉴权</strong>。
        </p>
      </section>
      <section>
        <h3>使用演示数据</h3>
        <p>
          首次打开会自动植入 5 条覆盖全部状态的演示需求。可随时重置为初始演示数据。
        </p>
      </section>
    </div>
    <template #footer>
      <button type="button" class="btn btn--ghost" @click="emit('close')">关闭</button>
      <button type="button" class="btn btn--danger" @click="requestReset">
        重置演示数据
      </button>
    </template>
  </BaseDialog>
</template>
