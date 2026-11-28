<template>
  <div class="page-wrap">
    <AppHeader :crumbs="crumbs" />

    <div class="proj-body">
      <!-- 左侧窄图标菜单 -->
      <aside class="side-menu">
        <div
          v-for="m in menus"
          :key="m.key"
          class="side-item"
          :class="{ active: activeMenu === m.key }"
          @click="activeMenu = m.key"
        >
          <el-badge
            v-if="m.key === 'todo'"
            :value="project?.assignedToMeCount || 0"
            :max="99"
            class="menu-badge"
            :class="{ 'badge-zero': !(project?.assignedToMeCount > 0) }"
          >
            <div class="side-item-inner">
              <el-icon :size="18"><component :is="m.icon" /></el-icon>
              <span class="label">{{ m.label }}</span>
            </div>
          </el-badge>
          <el-badge
            v-else-if="m.key === 'active'"
            :value="project?.activeIssueCount || 0"
            :max="99"
            type="primary"
            class="menu-badge menu-badge-blue"
            :class="{ 'badge-zero': !(project?.activeIssueCount > 0) }"
          >
            <div class="side-item-inner">
              <el-icon :size="18"><component :is="m.icon" /></el-icon>
              <span class="label">{{ m.label }}</span>
            </div>
          </el-badge>
          <template v-else>
            <el-icon :size="18"><component :is="m.icon" /></el-icon>
            <span class="label">{{ m.label }}</span>
          </template>
        </div>
      </aside>

      <!-- 右侧内容区 -->
      <main class="proj-content">
        <div v-if="project" class="proj-head">
          <div class="mini-cover">
            <img v-if="project.cover" :src="project.cover" alt="" />
            <span v-else :style="{ background: coverColor(project.name) }">{{ coverInitial(project.name) }}</span>
          </div>
          <div class="head-main">
            <div class="pname">
              {{ project.name }}
              <el-tag v-if="project.status === '归档'" type="info" size="small" effect="plain">已归档</el-tag>
            </div>
            <div class="pdesc">{{ project.description || '暂无描述' }}</div>
          </div>
        </div>

        <OverviewPanel
          v-if="activeMenu === 'overview' && project"
          :key="projectId"
          ref="overviewRef"
          :project-id="projectId"
          :members="members"
        />
        <IssueListPanel
          v-else-if="project && ['all', 'todo', 'assigned', 'reported', 'active'].includes(activeMenu)"
          :key="`${projectId}-${activeMenu}`"
          :project-id="projectId"
          :view="activeMenu"
          :members="members"
        />
        <MembersPanel
          v-else-if="project && activeMenu === 'members'"
          :key="projectId"
          :project-id="projectId"
          :members="members"
          @changed="loadProject"
        />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  DataAnalysis, Files, AlarmClock, User, EditPen, UserFilled, Warning
} from '@element-plus/icons-vue'
import AppHeader from '../components/AppHeader.vue'
import OverviewPanel from '../components/project/OverviewPanel.vue'
import MembersPanel from '../components/project/MembersPanel.vue'
import IssueListPanel from '../components/issue/IssueListPanel.vue'
import { getProject } from '../api'
import { useAuthStore } from '../stores/auth'
import { coverColor, coverInitial } from '../utils/format'

const route = useRoute()
const auth = useAuthStore()

const projectId = computed(() => route.params.id)
const project = ref(null)
const members = ref([])
const activeMenu = ref('overview')
const overviewRef = ref()

const menus = computed(() => {
  const base = [
    { key: 'overview', label: '项目概况', icon: DataAnalysis },
    { key: 'all', label: '所有问题', icon: Files },
    { key: 'active', label: '活动问题', icon: Warning },
    { key: 'todo', label: '我的待办', icon: AlarmClock },
    { key: 'assigned', label: '分配给我', icon: User },
    { key: 'reported', label: '我提交的', icon: EditPen }
  ]
  if (auth.isAdmin) {
    base.push({ key: 'members', label: '成员管理', icon: UserFilled })
  }
  return base
})

const crumbs = computed(() => [
  { label: '我的项目', to: '/' },
  { label: project.value?.name || '项目详情' }
])

async function loadProject() {
  const id = projectId.value
  if (!id) return
  const data = await getProject(id)
  if (projectId.value !== id) return
  project.value = data.project
  members.value = data.members || []
}

watch(projectId, () => {
  project.value = null
  members.value = []
  activeMenu.value = 'overview'
  loadProject().catch(() => {})
})

// 供子组件（抽屉/新建弹窗）在 新建/指派/转交 后刷新角标数字
provide('reloadProject', loadProject)

// 角标免刷新轮询：别人转交给我时，不刷新页面红点数字也会自动更新（仅静默拉取，不打扰当前列表）
const BADGE_POLL_MS = 30 * 1000
let badgeTimer = null

onMounted(async () => {
  await loadProject()
  badgeTimer = setInterval(() => {
    if (!document.hidden) loadProject().catch(() => {})
  }, BADGE_POLL_MS)
})

onUnmounted(() => {
  if (badgeTimer) clearInterval(badgeTimer)
})
</script>

<style scoped>
.page-wrap {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}

.proj-body {
  flex: 1;
  display: flex;
  align-items: stretch;
}

.side-menu {
  width: 132px;
  background: #fff;
  border-right: 1px solid #e8edf3;
  padding: 12px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
}

.side-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 12px 4px;
  border-radius: 8px;
  cursor: pointer;
  color: #5d7086;
  font-size: 12px;
  transition: background 0.15s ease, color 0.15s ease;
}

.side-item:hover {
  background: #f0f7fd;
  color: #0096e0;
}

.side-item.active {
  background: linear-gradient(90deg, #0077c8, #00a6f4);
  color: #fff;
  box-shadow: 0 4px 10px rgba(0, 150, 224, 0.3);
}

.side-item-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

/* 我的待办菜单红色数字角标 */
.menu-badge :deep(.el-badge__content) {
  top: 6px;
  right: 2px;
  transform: none;
  border: none;
  box-shadow: 0 2px 6px rgba(245, 63, 63, 0.4);
}
/* 活动问题菜单蓝色数字角标 */
.menu-badge-blue :deep(.el-badge__content) {
  background-color: #0096e0;
  box-shadow: 0 2px 6px rgba(0, 150, 224, 0.4);
}
.badge-zero :deep(.el-badge__content) {
  display: none;
}

.proj-content {
  flex: 1;
  min-width: 0;
  padding: 20px 24px;
}

.proj-head {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 18px;
}

.mini-cover {
  width: 52px;
  height: 52px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(0, 41, 77, 0.12);
}

.mini-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mini-cover span {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 24px;
  font-weight: 700;
}

.head-main .pname {
  font-size: 18px;
  font-weight: 700;
  color: #1c3d5a;
  display: flex;
  align-items: center;
  gap: 8px;
}

.head-main .pdesc {
  color: #98a6b7;
  font-size: 13px;
  margin-top: 2px;
}
</style>
