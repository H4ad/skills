<script setup lang="ts">
import examples from '../data/examples.json'

defineProps<{ kind: string, after?: boolean }>()
</script>

<template>
  <Timeline :jobs="examples[kind].jobs" :lead="examples[kind].lead" :total="examples[kind].total" :after="after" />
</template>
