<template>
  <span class="bc-tag" :class="`bc-tag--${severityTagType(value)}`">
    <span class="bc-tag-dot" />{{ severityLabel(value) }}
  </span>
</template>
<script setup>
import { severityTagType, severityLabel } from '../utils/format'
defineProps({ value: String })
</script>
