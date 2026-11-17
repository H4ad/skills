---
theme: default
title: TITLE
info: ONE-LINE SUMMARY
colorSchema: light
transition: slide-left
mdc: true
routerMode: hash
layout: cover
---

# TITLE

SUBTITLE

---
clicks: 1
---

# One real example

PR #NNNN changed N files under `path/`. Click to show what changes.

<ExampleTimeline kind="sample" :after="$clicks >= 1" class="mt-4" />

<div class="absolute right-12 top-44 w-64 p-3 rounded bg-amber-50 border border-amber-300 text-sm">
One sentence about what the reader should notice.
</div>

---
layout: center
---

# The numbers

<div class="grid grid-cols-3 gap-10 mt-8 text-center">
<div>
<div class="text-5xl font-bold">608</div>
<div class="opacity-70 mt-2">what was counted</div>
</div>
<div>
<div class="text-5xl font-bold">704 h</div>
<div class="opacity-70 mt-2">the total it adds up to</div>
</div>
<div v-click>
<div class="text-5xl font-bold text-red-600">40%</div>
<div class="opacity-70 mt-2">the share that is waste</div>
</div>
</div>

---

# Trap: why the obvious fix fails

<div class="grid grid-cols-2 gap-8 mt-6 items-start">
<Checks title="What the reader would see" :checks="[
  { name: 'check-a', state: 'success', note: 'Successful', required: true },
  { name: 'check-b', state: 'pending', note: 'Expected. Waiting for status', required: true },
]" />
<div v-click>

The evidence, with its source: a doc page, a probe, a PR number.

</div>
</div>

---

# The design

```mermaid {scale: 0.8}
flowchart LR
  a([input]) --> b[decide once]
  b --> c[work]
  c --> d{{report once}}
```

<v-clicks>

- One bullet per idea.
- Code shorthand: `<placeholder>` for any expression too long for a slide.

</v-clicks>

---

# What it saves

<div class="tight">

| Case | Count | Before | After | Saved |
| --- | ---: | ---: | ---: | ---: |
| case A | 120 | 10.7 min | **7.6 min** | 64 h of 133 h |
| case B | 301 | 10.7 min | 10.8 min | 195 h of 374 h |
| **all** | **421** | | | **259 h of 507 h** |

</div>

<v-clicks>

- Say which case does not improve, and why.
- Mark every estimate as an estimate.

</v-clicks>

---

# Rollout

<div class="grid grid-cols-3 gap-4 mt-8">
<div class="p-3 rounded border-2 border-green-500">
<div class="text-xs uppercase opacity-60">1. PR</div>
<div class="font-bold mt-1">First change</div>
<div class="text-sm mt-2">What it does, and why it is safe alone.</div>
</div>
<div v-click class="p-3 rounded border-2 border-amber-500">
<div class="text-xs uppercase opacity-60">2. Admin</div>
<div class="font-bold mt-1">Manual step</div>
<div class="text-sm mt-2">Who does it.</div>
</div>
<div v-click class="p-3 rounded border-2 border-blue-500">
<div class="text-xs uppercase opacity-60">3. PR</div>
<div class="font-bold mt-1">The change that pays</div>
<div class="text-sm mt-2">Why it has to come last.</div>
</div>
</div>

---

# Limits and open questions

<v-clicks>

- **A limit** stated plainly.
- **A decision** someone has to make.

</v-clicks>

---
layout: center
---

# Questions?
