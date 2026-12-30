<template>
  <div class="page-wrap">
    <AppHeader :crumbs="crumbs" />

    <div class="proj-body">
      <!-- 左侧暖雾胶囊导航 -->
      <aside class="side-menu">
        <div class="rail-heading">项目视图</div>
        <div
          v-for="m in primaryMenus"
          :key="m.key"
          class="side-item"
          :class="{ active: activeMenu === m.key }"
          @click="activeMenu = m.key"
        >
          <el-icon :size="16" class="side-icon"><component :is="m.icon" /></el-icon>
          <span class="label">{{ m.label }}</span>
          <span
            v-if="m.key === 'active' && (project?.activeIssueCount || 0) > 0"
            class="count-chip chip-blue"
          >
            {{ project.activeIssueCount > 99 ? '99+' : project.activeIssueCount }}
          </span>
          <span
            v-else-if="m.key === 'todo' && (project?.assignedToMeCount || 0) > 0"
            class="count-chip chip-terra"
          >
            {{ project.assignedToMeCount > 99 ? '99+' : project.assignedToMeCount }}
          </span>
        </div>

        <div class="rail-heading secondary">协作筛选</div>
        <div
          v-for="m in secondaryMenus"
          :key="m.key"
          class="side-item"
          :class="{ active: activeMenu === m.key }"
          @click="activeMenu = m.key"
        >
          <el-icon :size="16" class="side-icon"><component :is="m.icon" /></el-icon>
          <span class="label">{{ m.label }}</span>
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

const primaryMenus = [
  { key: 'overview', label: '项目概况', icon: DataAnalysis },
  { key: 'all', label: '所有问题', icon: Files },
  { key: 'active', label: '活动问题', icon: Warning },
  { key: 'todo', label: '我的待办', icon: AlarmClock }
]

const secondaryMenus = computed(() => {
  const list = [
    { key: 'assigned', label: '分配给我', icon: User },
    { key: 'reported', label: '我提交的', icon: EditPen }
  ]
  if (auth.isAdmin) {
    list.push({ key: 'members', label: '成员管理', icon: UserFilled })
  }
  return list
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
  align-items: flex-start;
  gap: 18px;
  padding: 6px 24px 28px;
}

.side-menu {
  width: 204px;
  background: var(--bc-rail);
  border: 1px solid rgba(66, 56, 42, 0.055);
  border-radius: var(--bc-r-xl);
  padding: 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  position: sticky;
  top: 72px;
}

.rail-heading {
  font-size: 11px;
  font-weight: 600;
  color: var(--bc-ink-3);
  padding: 6px 12px 4px;
  letter-spacing: 0.04em;
}

.rail-heading.secondary {
  margin-top: 8px;
}

.side-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 13px;
  cursor: pointer;
  color: var(--bc-ink-2);
  font-size: 13px;
  font-weight: 500;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
  user-select: none;
}

.side-item .side-icon {
  opacity: 0.72;
  flex-shrink: 0;
}

.side-item .label {
  flex: 1;
  min-width: 0;
}

.side-item:hover {
  background: rgba(255, 255, 255, 0.58);
  color: var(--bc-ink);
}

.side-item.active {
  background: var(--bc-surface);
  color: var(--bc-ink);
  font-weight: 600;
  box-shadow: 0 3px 10px rgba(48, 38, 24, 0.08), 0 1px 2px rgba(48, 38, 24, 0.04);
}

.side-item.active .side-icon {
  opacity: 1;
  color: var(--bc-ink);
}

.count-chip {
  min-width: 22px;
  height: 19px;
  padding: 0 6px;
  border-radius: var(--bc-r-pill);
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.chip-terra {
  background: var(--bc-terra);
  color: #fff;
}

.chip-blue {
  background: var(--bc-accent);
  color: #fff;
}

.proj-content {
  flex: 1;
  width: 100%;
  min-width: 0;
}

.proj-head {
  display: flex;
  align-items: center;
  gap: 15px;
  margin-bottom: 16px;
  padding: 4px 2px;
}

.mini-cover {
  width: 48px;
  height: 48px;
  border-radius: 15px;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 4px 14px rgba(48, 38, 24, 0.12);
}

.mini-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.mini-cover span {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 20px;
  font-weight: 700;
}

.head-main .pname {
  font-size: 19px;
  font-weight: 700;
  color: var(--bc-ink);
  letter-spacing: -0.025em;
  display: flex;
  align-items: center;
  gap: 8px;
}

.head-main .pdesc {
  color: var(--bc-ink-3);
  font-size: 13px;
  margin-top: 2px;
}

@media (max-width: 900px) {
  .proj-body {
    flex-direction: column;
    align-items: stretch;
    padding: 6px 16px 24px;
  }
  .side-menu {
    width: 100%;
    position: static;
    flex-direction: row;
    flex-wrap: wrap;
  }
  .rail-heading {
    display: none;
  }
}
</style>
