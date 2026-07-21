<template>
  <el-tag :type="statusTagType(value)" size="small" effect="dark" round>{{ value }}</el-tag>
</template>
<script setup>
import { statusTagType } from '../utils/format'
defineProps({ value: String })
</script>
