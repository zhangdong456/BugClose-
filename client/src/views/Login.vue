<template>
  <div class="login-page">
    <div class="bg-deco deco-1" />
    <div class="bg-deco deco-2" />

    <div class="login-card">
      <div class="brand">
        <div class="brand-icon">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none">
            <path d="M12 2 3 7v6c0 5 4 8.4 9 9 5-.6 9-4 9-9V7l-9-5Z" fill="#fff" opacity="0.95" />
            <path d="m9 12 2 2 4-4.5" stroke="#0096e0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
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
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #0067ad 0%, #0096e0 55%, #29b6f6 100%);
  position: relative;
  overflow: hidden;
}

.bg-deco {
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}

.deco-1 {
  width: 480px;
  height: 480px;
  top: -160px;
  right: -120px;
}

.deco-2 {
  width: 340px;
  height: 340px;
  bottom: -120px;
  left: -80px;
}

.login-card {
  width: 400px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 16px 48px rgba(0, 42, 80, 0.28);
  padding: 40px 40px 28px;
  position: relative;
  z-index: 1;
}

.brand {
  text-align: center;
  margin-bottom: 28px;
}

.brand-icon {
  width: 64px;
  height: 64px;
  margin: 0 auto 12px;
  border-radius: 16px;
  background: linear-gradient(135deg, #0077c8, #00a6f4);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(0, 150, 224, 0.4);
}

.brand-name {
  font-size: 26px;
  font-weight: 700;
  color: #1c3d5a;
  letter-spacing: 0.5px;
}

.brand-sub {
  font-size: 14px;
  color: #7a8ba0;
  margin-top: 4px;
  letter-spacing: 6px;
}

.submit {
  width: 100%;
  margin-top: 4px;
  font-weight: 600;
  letter-spacing: 8px;
  background: linear-gradient(90deg, #0077c8, #00a6f4);
  border: none;
}

.submit:hover {
  opacity: 0.92;
}

.foot {
  text-align: center;
  color: #9fb0c3;
  font-size: 12px;
  margin-top: 22px;
}
</style>
