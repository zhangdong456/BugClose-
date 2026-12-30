<template>
  <span class="bc-tag" :class="`bc-tag--${workStatusTagType(value)}`">
    <span class="bc-tag-dot" />{{ value }}
  </span>
</template>
<script setup>
import { workStatusTagType } from '../utils/format'
defineProps({ value: String })
</script>
