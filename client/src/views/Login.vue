<template>
  <div class="login-page">
    <div class="bg-deco deco-1" />
    <div class="bg-deco deco-2" />

    <div class="login-card">
      <div class="brand">
        <div class="brand-icon">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
            <path d="M12 2.5 3.5 7v5.8c0 4.9 3.7 8.1 8.5 8.7 4.8-.6 8.5-3.8 8.5-8.7V7L12 2.5Z" fill="#faf8f4" />
            <path d="m9 12 2 2 4-4.2" stroke="#1f1e1c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div class="brand-name">{{ appConfig.appName }}</div>
        <div class="brand-sub">缺陷管理平台</div>
      </div>

      <el-form ref="formRef" :model="form" :rules="rules" size="large" @keyup.enter="submit">
        <el-form-item prop="username">
          <el-input v-model="form.username" placeholder="用户名" :prefix-icon="User" autocomplete="username" />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="密码"
            :prefix-icon="Lock"
            show-password
            autocomplete="current-password"
          />
        </el-form-item>
        <el-button class="submit" type="primary" size="large" :loading="loading" @click="submit">
          登 录
        </el-button>
      </el-form>

      <div class="foot">公司内部 Bug 提交与跟踪系统</div>
    </div>

    <ChangePasswordDialog v-model="pwdVisible" force @changed="enter" />
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { User, Lock } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { appConfig } from '../utils/appConfig'
import ChangePasswordDialog from '../components/ChangePasswordDialog.vue'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const formRef = ref()
const loading = ref(false)
const pwdVisible = ref(false)
const form = reactive({ username: '', password: '' })

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
}

function enter() {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  router.push(redirect)
}

async function submit() {
  await formRef.value.validate()
  loading.value = true
  try {
    const user = await auth.login(form.username, form.password)
    if (user.mustChangePassword) {
      pwdVisible.value = true
    } else {
      ElMessage.success(`欢迎回来，${user.displayName}`)
      enter()
    }
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  background:
    radial-gradient(circle at 22% 24%, rgba(226, 203, 178, 0.42), transparent 46%),
    radial-gradient(circle at 80% 76%, rgba(196, 212, 232, 0.36), transparent 48%),
    var(--bc-canvas);
  position: relative;
  overflow: hidden;
}

.bg-deco {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}

.deco-1 {
  width: 440px;
  height: 440px;
  top: -160px;
  right: -120px;
  background: radial-gradient(circle, rgba(217, 181, 145, 0.22), transparent 70%);
}

.deco-2 {
  width: 360px;
  height: 360px;
  bottom: -140px;
  left: -100px;
  background: radial-gradient(circle, rgba(155, 175, 217, 0.2), transparent 70%);
}

.login-card {
  width: 400px;
  max-width: 100%;
  background: var(--bc-surface);
  border-radius: 28px;
  border: 1px solid var(--bc-border);
  box-shadow: 0 24px 64px rgba(48, 38, 24, 0.08);
  padding: 40px 36px 32px;
  position: relative;
  z-index: 1;
}

.brand {
  text-align: center;
  margin-bottom: 28px;
}

.brand-icon {
  width: 58px;
  height: 58px;
  margin: 0 auto 14px;
  border-radius: 18px;
  background: var(--bc-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 20px rgba(31, 30, 28, 0.18);
}

.brand-name {
  font-size: 24px;
  font-weight: 700;
  color: var(--bc-ink);
  letter-spacing: -0.03em;
}

.brand-sub {
  font-size: 12.5px;
  color: var(--bc-ink-3);
  margin-top: 4px;
  letter-spacing: 0.25em;
}

.login-card :deep(.el-input__wrapper) {
  border-radius: 14px;
  padding: 2px 14px;
  height: 44px;
}

.submit {
  width: 100%;
  height: 44px;
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 6px;
  border-radius: var(--bc-r-pill);
}

.foot {
  text-align: center;
  color: var(--bc-ink-3);
  font-size: 12px;
  margin-top: 22px;
}
</style>
