<script setup lang="ts">
import { computed } from 'vue'

interface Bar { name: string, group: string, start: number, end: number, skip?: boolean, added?: boolean }

const props = defineProps<{
  jobs: Bar[]
  after?: boolean
  lead?: { name: string, seconds: number }
  total?: string
}>()

const palette = ['#0d8fb5', '#b8860b', '#30a46c', '#e5484d', '#8e4ec6']
const groups = computed(() => [...new Set(props.jobs.filter(j => !j.added).map(j => j.group))])
const color = (j: Bar) => j.added ? '#7c5cff' : palette[groups.value.indexOf(j.group) % palette.length]

const leadSec = computed(() => props.lead?.seconds ?? 0)
const old = computed(() => props.jobs.filter(j => !j.added))
const before = computed(() => Math.max(...old.value.map(j => j.end)))
const scale = computed(() => before.value + leadSec.value)
const wall = computed(() => {
  if (!props.after) return before.value
  const kept = props.jobs.filter(j => !j.skip)
  return (kept.length ? Math.max(...kept.map(j => j.end)) : 0) + leadSec.value
})
const shift = computed(() => props.after ? leadSec.value : 0)
const pct = (s: number) => `${(s / scale.value) * 100}%`
const fmt = (s: number) => s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`
</script>

<template>
  <div class="tl">
    <div v-if="lead" class="row extra" :class="{ on: after }">
      <div class="label"><span class="grp">new</span>{{ lead.name }}</div>
      <div class="track"><div class="bar" :style="{ left: 0, width: pct(leadSec), background: '#7c5cff' }" /></div>
    </div>
    <div v-for="j in jobs" :key="j.group + j.name" class="row" :class="{ gone: after && j.skip, extra: j.added, on: after }">
      <div class="label"><span class="grp">{{ j.added ? 'new' : j.group }}</span>{{ j.name }}</div>
      <div class="track">
        <div class="bar" :style="{ left: pct(j.start + (j.skip ? 0 : shift)), width: pct(j.end - j.start), background: color(j) }">
          <span>{{ after && j.skip ? 'skipped' : fmt(j.end - j.start) }}</span>
        </div>
      </div>
    </div>
    <div class="row foot">
      <div class="label">{{ total ?? 'Total' }}</div>
      <div class="track">
        <div class="wall" :style="{ width: pct(wall) }" />
        <span class="wall-label" :style="{ left: pct(wall) }">{{ fmt(wall) }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tl { font-size: 0.66rem; line-height: 1; }
.row { display: grid; grid-template-columns: 12rem 1fr; align-items: center; height: 1.12rem; transition: opacity .5s; }
.row.gone { opacity: .25; }
.row.gone .bar { background: repeating-linear-gradient(45deg, #999 0 3px, transparent 3px 7px) !important; color: inherit; }
.row.extra { height: 0; opacity: 0; overflow: hidden; transition: all .5s; }
.row.extra.on { height: 1.12rem; opacity: 1; }
.label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: .5rem; }
.grp { display: inline-block; width: 2.3rem; font-size: .55rem; opacity: .55; text-transform: uppercase; }
.track { position: relative; height: .85rem; }
.bar { position: absolute; top: 0; height: 100%; border-radius: 3px; display: flex; align-items: center; padding-left: 4px; color: white; font-size: .55rem; white-space: nowrap; transition: left .6s, opacity .5s; }
.foot { margin-top: .35rem; border-top: 1px solid #8884; padding-top: .35rem; height: 1.6rem; font-weight: 700; font-size: .75rem; }
.wall { height: .45rem; background: #e5484d; border-radius: 3px; transition: width .6s; }
.wall-label { position: absolute; top: -.2rem; margin-left: .45rem; transition: left .6s; white-space: nowrap; }
</style>
