<template>
  <el-tag :type="severityTagType(value)" size="small" effect="dark" round>{{ value }}</el-tag>
</template>
<script setup>
import { severityTagType } from '../utils/format'
defineProps({ value: String })
</script>
