<template>
  <div class="page-wrap">
    <AppHeader
      :crumbs="[{ label: '我的项目' }]"
      searchable
      :search-value="keyword"
      search-placeholder="快速搜索项目"
      @update:search-value="keyword = $event"
      @search="load"
    />

    <div class="bc-page">
      <div class="toolbar">
        <div class="view-toggle">
          <el-radio-group v-model="viewMode">
            <el-radio-button value="card">
              <el-icon><Grid /></el-icon>&nbsp;大图标
            </el-radio-button>
            <el-radio-button value="list">
              <el-icon><List /></el-icon>&nbsp;小图标
            </el-radio-button>
          </el-radio-group>
        </div>
        <el-button v-if="auth.isAdmin" type="primary" :icon="Plus" @click="openCreate">添加项目</el-button>
      </div>

      <div v-loading="loading">
        <el-empty v-if="!loading && !projects.length" description="暂无项目" :image-size="120" />

        <!-- 卡片模式 -->
        <div v-else-if="viewMode === 'card'" class="card-grid">
          <el-badge
            v-for="p in projects"
            :key="p.id"
            :value="p.assignedToMeCount || 0"
            :max="99"
            class="count-badge card-badge"
            :class="{ 'badge-zero': !(p.assignedToMeCount > 0) }"
          >
            <div class="proj-card" @click="openProject(p)">
              <div class="cover">
                <img v-if="p.cover" :src="p.cover" alt="" />
                <span v-else class="cover-initial" :style="{ background: coverColor(p.name) }">
                  {{ coverInitial(p.name) }}
                </span>
                <el-tag v-if="p.status === '归档'" class="arch-tag" type="info" size="small" effect="dark">已归档</el-tag>
              </div>
              <div class="info">
                <div class="pname" :title="p.name">{{ p.name }}</div>
                <div class="pdesc" :title="p.description">{{ p.description || '暂无描述' }}</div>
                <div class="meta">
                  <span><el-icon><User /></el-icon>{{ p.memberCount }} 成员</span>
                  <span><el-icon><Document /></el-icon>{{ p.issueCount }} 问题</span>
                </div>
              </div>
            </div>
          </el-badge>
        </div>

        <!-- 列表模式 -->
        <div v-else class="list-wrap bc-card">
          <div
            v-for="p in projects"
            :key="p.id"
            class="proj-row"
            @click="openProject(p)"
          >
            <div class="mini-cover">
              <img v-if="p.cover" :src="p.cover" alt="" />
              <span v-else :style="{ background: coverColor(p.name) }">{{ coverInitial(p.name) }}</span>
            </div>
            <div class="row-main">
              <div class="pname">
                <el-badge
                  :value="p.assignedToMeCount || 0"
                  :max="99"
                  class="count-badge row-badge"
                  :class="{ 'badge-zero': !(p.assignedToMeCount > 0) }"
                >
                  <span>{{ p.name }}</span>
                </el-badge>
                <el-tag v-if="p.status === '归档'" type="info" size="small" effect="plain">已归档</el-tag>
              </div>
              <div class="pdesc">{{ p.description || '暂无描述' }}</div>
            </div>
            <div class="row-meta">{{ p.memberCount }} 成员</div>
            <div class="row-meta">{{ p.issueCount }} 问题</div>
            <el-icon class="go"><ArrowRight /></el-icon>
          </div>
        </div>
      </div>
    </div>

    <CreateProjectDialog v-model="dialogVisible" @saved="load" />
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, Grid, List } from '@element-plus/icons-vue'
import AppHeader from '../components/AppHeader.vue'
import CreateProjectDialog from '../components/CreateProjectDialog.vue'
import { listProjects } from '../api'
import { useAuthStore } from '../stores/auth'
import { coverColor, coverInitial } from '../utils/format'

const auth = useAuthStore()
const router = useRouter()

const projects = ref([])
const loading = ref(false)
const keyword = ref('')
const viewMode = ref(localStorage.getItem('projectViewMode') || 'card')
const dialogVisible = ref(false)

let debounceTimer = null
watch(keyword, () => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(load, 300)
})

watch(viewMode, (v) => localStorage.setItem('projectViewMode', v))

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    const data = await listProjects(keyword.value.trim())
    projects.value = data.list || []
  } finally {
    if (!silent) loading.value = false
  }
}

function openCreate() {
  dialogVisible.value = true
}

function openProject(p) {
  router.push(`/project/${p.id}`)
}

// 角标免刷新轮询：静默刷新项目列表，红点数字自动更新（不触发 loading 遮罩）
const BADGE_POLL_MS = 30 * 1000
let badgeTimer = null

onMounted(() => {
  load()
  badgeTimer = setInterval(() => {
    if (!document.hidden) load(true).catch(() => {})
  }, BADGE_POLL_MS)
})

onUnmounted(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  if (badgeTimer) clearInterval(badgeTimer)
})
</script>

<style scoped>
.page-wrap {
  min-height: 100%;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.card-grid {
  display: grid;
  /* 固定列宽 + 左对齐：避免项目少时卡片被 1fr 拉伸、视觉间距过大 */
  grid-template-columns: repeat(auto-fill, 230px);
  gap: 16px;
  justify-content: start;
}

.proj-card {
  background: #fff;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 1px 4px rgba(0, 41, 77, 0.08);
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.proj-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px rgba(0, 41, 77, 0.16);
}

.cover {
  height: 130px;
  position: relative;
  background: #eef2f6;
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-initial {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 52px;
  font-weight: 700;
}

.arch-tag {
  position: absolute;
  top: 10px;
  right: 10px;
}

.info {
  padding: 12px 14px 14px;
}

.pname {
  font-size: 15px;
  font-weight: 600;
  color: #1c3d5a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdesc {
  font-size: 12px;
  color: #98a6b7;
  margin-top: 4px;
  height: 18px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  display: flex;
  gap: 16px;
  margin-top: 10px;
  color: #7a8ba0;
  font-size: 12px;
}

.meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.list-wrap {
  padding: 4px 16px;
}

.proj-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 4px;
  border-bottom: 1px solid #f0f2f5;
  cursor: pointer;
}

.proj-row:last-child {
  border-bottom: none;
}

.proj-row:hover {
  background: #f7fafd;
}

.mini-cover {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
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
  font-size: 20px;
  font-weight: 700;
}

.row-main {
  flex: 1;
  min-width: 0;
}

.row-main .pname {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-main .pdesc {
  height: auto;
}

.row-meta {
  width: 90px;
  color: #7a8ba0;
  font-size: 13px;
  text-align: center;
  flex-shrink: 0;
}

.go {
  color: #b8c6d4;
}

/* 分配给我红色数字角标 */
.count-badge :deep(.el-badge__content) {
  z-index: 2;
  border: none;
  box-shadow: 0 2px 6px rgba(245, 63, 63, 0.4);
}
.badge-zero :deep(.el-badge__content) {
  display: none;
}
.card-badge {
  display: block;
}
.card-badge :deep(.el-badge__content) {
  top: 12px;
  right: 14px;
  transform: none;
}
.row-badge {
  display: inline-block;
}
.row-badge :deep(.el-badge__content) {
  top: 4px;
  transform: translateX(60%);
}
</style>
