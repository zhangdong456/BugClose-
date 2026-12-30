<template>
  <span class="bc-tag" :class="`bc-tag--${typeTagType(value)}`">{{ value }}</span>
</template>
<script setup>
import { typeTagType } from '../utils/format'
defineProps({ value: String })
</script>
