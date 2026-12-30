<template>
  <div>
    <header class="bc-header">
      <div class="logo" @click="$router.push('/')">
        <span class="logo-icon">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <path d="M12 2.5 3.5 7v5.8c0 4.9 3.7 8.1 8.5 8.7 4.8-.6 8.5-3.8 8.5-8.7V7L12 2.5Z" fill="#faf8f4" />
            <path d="m9 12 2 2 4-4.2" stroke="#1f1e1c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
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
          <el-avatar :size="26" class="avatar">{{ avatarText }}</el-avatar>
          <span class="uname">{{ auth.user?.displayName }}</span>
          <span v-if="auth.user" class="urole">{{ auth.user.role === 'admin' ? '管理员' : '员工' }}</span>
          <el-icon class="uarrow"><ArrowDown /></el-icon>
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
  color: var(--bc-ink);
  outline: none;
  padding: 4px 12px 4px 5px;
  border-radius: var(--bc-r-pill);
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  box-shadow: var(--bc-shadow-card);
  transition: box-shadow 0.16s ease, border-color 0.16s ease;
}
.user-entry:hover {
  border-color: var(--bc-border-strong);
  box-shadow: var(--bc-shadow-lift);
}
.user-entry .uname {
  font-size: 13px;
  font-weight: 600;
  color: var(--bc-ink);
}
.user-entry .urole {
  font-size: 11px;
  color: var(--bc-ink-3);
}
.user-entry .uarrow {
  font-size: 12px;
  color: var(--bc-ink-3);
}
.avatar {
  background: #e8dfd1;
  color: #544736;
  font-size: 12px;
  font-weight: 700;
}
.meta {
  color: var(--bc-ink-3);
  font-size: 12px;
}
</style>
