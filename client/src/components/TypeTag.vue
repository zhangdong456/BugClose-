<template>
  <el-tag :type="typeTagType(value)" size="small" effect="light" round>{{ value }}</el-tag>
</template>
<script setup>
import { typeTagType } from '../utils/format'
defineProps({ value: String })
</script>
