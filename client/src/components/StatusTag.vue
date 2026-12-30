<template>
  <span class="bc-tag" :class="`bc-tag--${statusTagType(value)}`">
    <span class="bc-tag-dot" />{{ value }}
  </span>
</template>
<script setup>
import { statusTagType } from '../utils/format'
defineProps({ value: String })
</script>
