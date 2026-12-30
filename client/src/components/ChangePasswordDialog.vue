<template>
  <el-dialog
    :model-value="modelValue"
    title="修改密码"
    width="420px"
    :close-on-click-modal="false"
    :show-close="!force"
    :close-on-press-escape="!force"
    @update:model-value="$emit('update:modelValue', $event)"
    @open="reset"
  >
    <div v-if="force" class="force-tip">
      <el-icon color="#c97a18"><WarningFilled /></el-icon>
      首次登录 / 密码已重置，请先修改密码后再使用系统
    </div>
    <el-form ref="formRef" :model="form" :rules="rules" label-width="80px">
      <el-form-item label="旧密码" prop="oldPassword">
        <el-input v-model="form.oldPassword" type="password" show-password placeholder="请输入旧密码" />
      </el-form-item>
      <el-form-item label="新密码" prop="newPassword">
        <el-input v-model="form.newPassword" type="password" show-password placeholder="至少 6 位" />
      </el-form-item>
      <el-form-item label="确认密码" prop="confirm">
        <el-input v-model="form.confirm" type="password" show-password placeholder="再次输入新密码" @keyup.enter="submit" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button v-if="!force" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="loading" @click="submit">确定</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'

const props = defineProps({
  modelValue: Boolean,
  force: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'changed'])

const auth = useAuthStore()
const formRef = ref()
const loading = ref(false)
const form = reactive({ oldPassword: '', newPassword: '', confirm: '' })

const rules = {
  oldPassword: [{ required: true, message: '请输入旧密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, message: '新密码至少 6 位', trigger: 'blur' }
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (r, v, cb) => (v === form.newPassword ? cb() : cb(new Error('两次输入的密码不一致'))),
      trigger: 'blur'
    }
  ]
}

function reset() {
  form.oldPassword = ''
  form.newPassword = ''
  form.confirm = ''
  formRef.value?.clearValidate()
}

async function submit() {
  await formRef.value.validate()
  loading.value = true
  try {
    await auth.changePassword(form.oldPassword, form.newPassword)
    ElMessage.success('密码修改成功')
    emit('update:modelValue', false)
    emit('changed')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.force-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bc-amber-soft);
  border: 1px solid rgba(201, 122, 24, 0.2);
  color: var(--bc-amber-text);
  border-radius: 12px;
  padding: 10px 14px;
  margin-bottom: 16px;
  font-size: 13px;
}
</style>
