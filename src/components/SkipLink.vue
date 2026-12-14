<script setup lang="ts">
function skipToMain(): void {
  const main = document.getElementById('main-content')
  if (!main) return
  main.focus()
  main.scrollIntoView({ block: 'start' })
}
</script>

<template>
  <a class="skip-link" href="#main-content" @click.prevent="skipToMain">跳到主内容</a>
</template>
