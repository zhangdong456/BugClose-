<template>
  <div>
    <header class="bc-header">
      <div class="logo" @click="$router.push('/')">
        <span class="logo-icon">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <path d="M12 2 3 7v6c0 5 4 8.4 9 9 5-.6 9-4 9-9V7l-9-5Z" fill="#fff" opacity="0.95" />
            <path d="m9 12 2 2 4-4.5" stroke="#0096e0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ appConfig.appName }}
      </div>

      <el-breadcrumb v-if="crumbs.length" separator="/">
        <el-breadcrumb-item v-for="(c, i) in crumbs" :key="i" :to="c.to">{{ c.label }}</el-breadcrumb-item>
      </el-breadcrumb>

      <div class="header-search" v-if="searchable">
        <el-input
          :model-value="searchValue"
          :placeholder="searchPlaceholder"
          clearable
          style="width: 260px"
          @update:model-value="$emit('update:searchValue', $event)"
          @keyup.enter="$emit('search')"
          @clear="$emit('search')"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
      </div>

      <div class="spacer" />

      <slot name="right" />

      <el-dropdown trigger="click" @command="onCommand">
        <span class="user-entry">
          <el-avatar :size="30" class="avatar">{{ avatarText }}</el-avatar>
          <span class="uname">{{ auth.user?.displayName }}</span>
          <el-icon><ArrowDown /></el-icon>
        </span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item disabled>
              <span class="meta">{{ auth.user?.username }} · {{ auth.user?.role === 'admin' ? '管理员' : '员工' }}</span>
            </el-dropdown-item>
            <el-dropdown-item v-if="auth.isAdmin" command="admin" divided>
              <el-icon><Setting /></el-icon>后台管理
            </el-dropdown-item>
            <el-dropdown-item command="password" :divided="auth.isAdmin">
              <el-icon><Key /></el-icon>修改密码
            </el-dropdown-item>
            <el-dropdown-item command="logout" divided>
              <el-icon><SwitchButton /></el-icon>退出登录
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </header>

    <ChangePasswordDialog v-model="pwdVisible" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { appConfig } from '../utils/appConfig'
import ChangePasswordDialog from './ChangePasswordDialog.vue'

const props = defineProps({
  crumbs: { type: Array, default: () => [] },
  searchable: { type: Boolean, default: false },
  searchValue: { type: String, default: '' },
  searchPlaceholder: { type: String, default: '快速搜索' }
})
defineEmits(['update:searchValue', 'search'])

const auth = useAuthStore()
const router = useRouter()
const pwdVisible = ref(false)

const avatarText = computed(() => (auth.user?.displayName || '?').trim().charAt(0))

async function onCommand(cmd) {
  if (cmd === 'admin') router.push('/admin')
  else if (cmd === 'password') pwdVisible.value = true
  else if (cmd === 'logout') {
    try {
      await ElMessageBox.confirm('确定退出登录吗？', '退出登录', { type: 'warning' })
    } catch {
      return
    }
    auth.logout()
    router.push('/login')
  }
}
</script>

<style scoped>
.spacer {
  flex: 1;
}
.user-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  color: #fff;
  outline: none;
}
.user-entry .uname {
  font-size: 14px;
  font-weight: 500;
}
.avatar {
  background: rgba(255, 255, 255, 0.25);
  color: #fff;
  font-weight: 600;
}
.meta {
  color: #98a6b7;
  font-size: 12px;
}
</style>
