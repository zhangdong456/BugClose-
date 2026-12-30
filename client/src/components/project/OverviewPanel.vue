<template>
  <div v-loading="loading">
    <template v-if="overview">
      <!-- 5 大白瓷主指标卡 -->
      <div class="stat-row">
        <div class="stat-tile">
          <div class="stat-head">
            <span class="stat-dot-label"><span class="sdot sdot-blue" />总数</span>
            <span class="stat-ratio">{{ overview.total ? '100%' : '0%' }}</span>
          </div>
          <div class="stat-num">{{ overview.total }}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-head">
            <span class="stat-dot-label"><span class="sdot sdot-terra" />未解决</span>
            <span class="stat-ratio">{{ pct(overview['未解决']) }}</span>
          </div>
          <div class="stat-num">{{ overview['未解决'] }}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-head">
            <span class="stat-dot-label"><span class="sdot sdot-amber" />待审核</span>
            <span class="stat-ratio">{{ pct(overview['待审核']) }}</span>
          </div>
          <div class="stat-num">{{ overview['待审核'] }}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-head">
            <span class="stat-dot-label"><span class="sdot sdot-sage" />已解决</span>
            <span class="stat-ratio">{{ pct(overview['已解决']) }}</span>
          </div>
          <div class="stat-num">{{ overview['已解决'] }}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-head">
            <span class="stat-dot-label"><span class="sdot sdot-stone" />已关闭</span>
            <span class="stat-ratio">{{ pct(overview['已关闭']) }}</span>
          </div>
          <div class="stat-num">{{ overview['已关闭'] }}</div>
        </div>
      </div>

      <!-- 暖白横向副指标带：严重程度 + 成员 -->
      <div class="sub-strip">
        <div class="sub-cell">
          <span class="sub-cell-k">严重程度 · 低</span>
          <span class="sub-cell-v v-blue">{{ overview.severity?.['普通'] ?? 0 }}</span>
        </div>
        <div class="sub-cell">
          <span class="sub-cell-k">严重程度 · 中</span>
          <span class="sub-cell-v v-amber">{{ overview.severity?.['紧急'] ?? 0 }}</span>
        </div>
        <div class="sub-cell">
          <span class="sub-cell-k">严重程度 · 高</span>
          <span class="sub-cell-v v-terra">{{ overview.severity?.['严重'] ?? 0 }}</span>
        </div>
        <div class="sub-cell">
          <span class="sub-cell-k">项目成员</span>
          <span class="sub-cell-v v-plum">{{ overview.memberCount }}</span>
        </div>
      </div>

      <!-- 最新问题 -->
      <div class="bc-card latest">
        <div class="sec-bar">
          <span class="sec-title">最新问题</span>
          <span class="sec-hint">点击条目打开右侧详情抽屉</span>
        </div>
        <div v-if="overview.latestIssues?.length" class="latest-list">
          <div v-for="it in overview.latestIssues" :key="it.id" class="latest-item" @click="openIssue(it)">
            <span class="seq">#{{ it.seq }}</span>
            <TypeTag :value="it.type" />
            <span class="t" :title="it.title">{{ it.title }}</span>
            <StatusTag :value="it.status" />
            <SeverityTag :value="it.severity" />
            <span class="time">{{ it.reporterName }} · {{ formatDateTime(it.createdAt) }}</span>
          </div>
        </div>
        <el-empty v-else description="暂无问题" :image-size="80" />
      </div>
    </template>

    <IssueDrawer
      v-model="drawerVisible"
      :issue-id="activeIssueId"
      :members="members"
      @changed="load"
    />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import StatusTag from '../StatusTag.vue'
import SeverityTag from '../SeverityTag.vue'
import TypeTag from '../TypeTag.vue'
import IssueDrawer from '../issue/IssueDrawer.vue'
import { getProjectOverview } from '../../api'
import { formatDateTime } from '../../utils/format'

const props = defineProps({
  projectId: { type: [Number, String], required: true },
  members: { type: Array, default: () => [] }
})

const overview = ref(null)
const loading = ref(false)
const drawerVisible = ref(false)
const activeIssueId = ref(null)

let loadSeq = 0

function pct(val) {
  const total = Number(overview.value?.total || 0)
  if (!total) return '0%'
  return `${Math.round((Number(val || 0) / total) * 100)}%`
}

async function load() {
  if (!props.projectId) return
  const seq = ++loadSeq
  loading.value = true
  try {
    const data = await getProjectOverview(props.projectId)
    if (seq !== loadSeq) return
    overview.value = data
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function openIssue(it) {
  activeIssueId.value = it.id
  drawerVisible.value = true
}

watch(() => props.projectId, load)
defineExpose({ reload: load })
onMounted(load)
</script>

<style scoped>
.stat-row {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
  margin-bottom: 12px;
}

.stat-tile {
  background: var(--bc-surface);
  border-radius: var(--bc-r-lg);
  border: 1px solid var(--bc-border);
  box-shadow: var(--bc-shadow-card);
  padding: 16px 16px 14px;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.stat-tile:hover {
  transform: translateY(-2px);
  box-shadow: var(--bc-shadow-lift);
}

.stat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.stat-dot-label {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--bc-ink-2);
}

.sdot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.sdot-blue { background: var(--bc-accent); }
.sdot-terra { background: var(--bc-terra); }
.sdot-amber { background: var(--bc-amber); }
.sdot-sage { background: var(--bc-sage); }
.sdot-stone { background: var(--bc-stone); }

.stat-ratio {
  font-size: 11.5px;
  color: var(--bc-ink-3);
  font-variant-numeric: tabular-nums;
}

.stat-num {
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.05;
  color: var(--bc-ink);
  font-variant-numeric: tabular-nums;
}

.sub-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: var(--bc-surface-warm);
  border: 1px solid var(--bc-border);
  border-radius: var(--bc-r-lg);
  margin-bottom: 16px;
  overflow: hidden;
}

.sub-cell {
  padding: 13px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sub-cell + .sub-cell {
  border-left: 1px solid var(--bc-border);
}

.sub-cell-k {
  font-size: 12.5px;
  color: var(--bc-ink-2);
}

.sub-cell-v {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.v-blue { color: var(--bc-accent-text); }
.v-amber { color: var(--bc-amber-text); }
.v-terra { color: var(--bc-terra-text); }
.v-plum { color: var(--bc-plum); }

.latest {
  margin-top: 0;
}

.sec-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.sec-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--bc-ink);
}

.sec-hint {
  font-size: 12px;
  color: var(--bc-ink-3);
}

.latest-list {
  display: flex;
  flex-direction: column;
}

.latest-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  border-radius: 13px;
  cursor: pointer;
  transition: background 0.14s ease;
}

.latest-item + .latest-item {
  border-top: 1px solid var(--bc-divider);
}

.latest-item:hover {
  background: var(--bc-canvas);
}

.latest-item .seq {
  font-family: var(--bc-mono);
  color: var(--bc-ink-3);
  font-size: 12.5px;
  font-weight: 600;
  width: 58px;
  flex-shrink: 0;
}

.latest-item .t {
  flex: 1;
  min-width: 0;
  color: var(--bc-ink);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.latest-item .time {
  color: var(--bc-ink-3);
  font-size: 12px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 960px) {
  .stat-row {
    grid-template-columns: repeat(3, 1fr);
  }
  .sub-strip {
    grid-template-columns: repeat(2, 1fr);
  }
  .sub-cell:nth-child(3) {
    border-left: none;
    border-top: 1px solid var(--bc-border);
  }
  .sub-cell:nth-child(4) {
    border-top: 1px solid var(--bc-border);
  }
}
</style>
