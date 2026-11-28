<template>
  <el-tag :type="severityTagType(value)" size="small" effect="dark" round>{{ severityLabel(value) }}</el-tag>
</template>
<script setup>
import { severityTagType, severityLabel } from '../utils/format'
defineProps({ value: String })
</script>
