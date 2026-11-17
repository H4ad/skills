<script setup lang="ts">
defineProps<{
  title?: string
  checks: { name: string, state: 'pending' | 'success' | 'skipped' | 'failure', note?: string, required?: boolean }[]
}>()
const icon = { pending: '●', success: '✓', skipped: '⊘', failure: '✕' }
</script>

<template>
  <div class="box">
    <div v-if="title" class="head">{{ title }}</div>
    <div v-for="c in checks" :key="c.name + c.note" class="check">
      <span class="icon" :class="c.state">{{ icon[c.state] }}</span>
      <code>{{ c.name }}</code>
      <span class="note">{{ c.note }}</span>
      <span v-if="c.required" class="req">Required</span>
    </div>
  </div>
</template>

<style scoped>
.box { border: 1px solid #8886; border-radius: 8px; overflow: hidden; font-size: .8rem; }
.head { padding: .5rem .8rem; font-weight: 600; background: #8881; border-bottom: 1px solid #8884; }
.check { display: grid; grid-template-columns: 1.4rem 9rem 1fr auto; align-items: center; gap: .3rem; padding: .4rem .8rem; border-bottom: 1px solid #8882; }
.check:last-child { border-bottom: none; }
.icon { font-weight: 700; text-align: center; }
.pending { color: #d4a200; }
.success { color: #30a46c; }
.skipped { color: #888; }
.failure { color: #e5484d; }
.note { opacity: .7; }
.req { font-size: .65rem; border: 1px solid #8886; border-radius: 1rem; padding: .05rem .5rem; opacity: .8; }
</style>
