<template>
  <el-tag :type="workStatusTagType(value)" size="small" effect="plain" round>{{ value }}</el-tag>
</template>
<script setup>
import { workStatusTagType } from '../utils/format'
defineProps({ value: String })
</script>
