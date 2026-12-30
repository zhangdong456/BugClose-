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
          <div
            v-for="p in projects"
            :key="p.id"
            class="proj-card"
            @click="openProject(p)"
          >
            <div class="card-top">
              <div class="card-icon">
                <img v-if="p.cover" :src="p.cover" alt="" />
                <span v-else class="cover-initial" :style="{ background: coverColor(p.name) }">
                  {{ coverInitial(p.name) }}
                </span>
              </div>
              <div class="card-badges">
                <span v-if="p.assignedToMeCount > 0" class="todo-chip">
                  {{ p.assignedToMeCount > 99 ? '99+' : p.assignedToMeCount }} 待办
                </span>
                <span v-if="p.status === '归档'" class="bc-tag bc-tag--info">已归档</span>
              </div>
            </div>
            <div class="pname" :title="p.name">{{ p.name }}</div>
            <div class="pdesc" :title="p.description">{{ p.description || '暂无描述' }}</div>
            <div class="meta">
              <span><el-icon><User /></el-icon>{{ p.memberCount }} 成员</span>
              <span><el-icon><Document /></el-icon>{{ p.issueCount }} 问题</span>
            </div>
          </div>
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
                <span class="pname-text">{{ p.name }}</span>
                <span v-if="p.assignedToMeCount > 0" class="todo-chip compact">
                  {{ p.assignedToMeCount > 99 ? '99+' : p.assignedToMeCount }}
                </span>
                <span v-if="p.status === '归档'" class="bc-tag bc-tag--info">已归档</span>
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
  grid-template-columns: repeat(auto-fill, minmax(236px, 268px));
  gap: 16px;
  justify-content: start;
}

.proj-card {
  background: var(--bc-surface);
  border-radius: 22px;
  border: 1px solid var(--bc-border);
  box-shadow: var(--bc-shadow-card);
  padding: 18px;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  display: flex;
  flex-direction: column;
}

.proj-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--bc-shadow-lift);
  border-color: var(--bc-border-strong);
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.card-icon {
  width: 48px;
  height: 48px;
  border-radius: 15px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--bc-subtle);
  box-shadow: 0 4px 12px rgba(48, 38, 24, 0.08);
}

.card-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-initial {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 21px;
  font-weight: 700;
}

.card-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.todo-chip {
  min-width: 22px;
  height: 21px;
  padding: 0 8px;
  border-radius: var(--bc-r-pill);
  background: var(--bc-terra);
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 2px 6px rgba(214, 69, 58, 0.28);
}

.todo-chip.compact {
  height: 19px;
  padding: 0 6px;
  font-size: 11px;
}

.pname {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--bc-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: -0.01em;
}

.pdesc {
  font-size: 12.5px;
  color: var(--bc-ink-3);
  margin-top: 5px;
  line-height: 1.5;
  height: 37px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.meta {
  display: flex;
  gap: 16px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--bc-border);
  color: var(--bc-ink-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.list-wrap {
  padding: 10px 14px;
}

.proj-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 12px;
  border-radius: 14px;
  cursor: pointer;
  transition: background 0.14s ease;
}

.proj-row + .proj-row {
  border-top: 1px solid var(--bc-divider);
}

.proj-row:hover {
  background: var(--bc-canvas);
}

.mini-cover {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(48, 38, 24, 0.08);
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
  font-size: 18px;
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

.row-main .pname-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-main .pdesc {
  height: auto;
  margin-top: 2px;
  -webkit-line-clamp: 1;
}

.row-meta {
  width: 90px;
  color: var(--bc-ink-2);
  font-size: 13px;
  text-align: center;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.go {
  color: var(--bc-ink-3);
}
</style>
