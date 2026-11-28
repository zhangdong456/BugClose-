<template>
  <div v-loading="loading">
    <template v-if="overview">
      <!-- 主统计色块 -->
      <div class="stat-row">
        <div class="stat-card" style="background: linear-gradient(135deg, #0096e0, #33b1ea)">
          <span class="stat-title">总数</span>
          <span class="stat-value">{{ overview.total }}</span>
        </div>
        <div class="stat-card" style="background: linear-gradient(135deg, #e8564a, #f0796f)">
          <span class="stat-title">未解决</span>
          <span class="stat-value">{{ overview['未解决'] }}</span>
        </div>
        <div class="stat-card" style="background: linear-gradient(135deg, #f0922f, #f6b25e)">
          <span class="stat-title">待审核</span>
          <span class="stat-value">{{ overview['待审核'] }}</span>
        </div>
        <div class="stat-card" style="background: linear-gradient(135deg, #2fb56e, #54c98d)">
          <span class="stat-title">已解决</span>
          <span class="stat-value">{{ overview['已解决'] }}</span>
        </div>
        <div class="stat-card" style="background: linear-gradient(135deg, #8a97a6, #a9b5c1)">
          <span class="stat-title">已关闭</span>
          <span class="stat-value">{{ overview['已关闭'] }}</span>
        </div>
      </div>

      <!-- 严重程度 + 成员 -->
      <div class="stat-row sub">
        <div class="stat-card small" style="background: linear-gradient(135deg, #4d8fd6, #74aae4)">
          <span class="stat-title">低</span>
          <span class="stat-value">{{ overview.severity?.['普通'] ?? 0 }}</span>
        </div>
        <div class="stat-card small" style="background: linear-gradient(135deg, #f0922f, #f6b25e)">
          <span class="stat-title">中</span>
          <span class="stat-value">{{ overview.severity?.['紧急'] ?? 0 }}</span>
        </div>
        <div class="stat-card small" style="background: linear-gradient(135deg, #d84a3f, #e86e64)">
          <span class="stat-title">高</span>
          <span class="stat-value">{{ overview.severity?.['严重'] ?? 0 }}</span>
        </div>
        <div class="stat-card small" style="background: linear-gradient(135deg, #7c5cfc, #9c85fd)">
          <span class="stat-title">项目成员</span>
          <span class="stat-value">{{ overview.memberCount }}</span>
        </div>
      </div>

      <!-- 最新问题 -->
      <div class="bc-card latest">
        <div class="sec-title">最新问题</div>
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
  gap: 16px;
  margin-bottom: 16px;
}

.stat-row.sub {
  grid-template-columns: repeat(4, 1fr);
}

.stat-card.small {
  min-height: 80px;
}

.stat-card.small .stat-value {
  font-size: 26px;
}

.latest {
  margin-top: 4px;
}

.sec-title {
  font-size: 15px;
  font-weight: 600;
  color: #33475b;
  margin-bottom: 12px;
}

.latest-list {
  display: flex;
  flex-direction: column;
}

.latest-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 4px;
  border-bottom: 1px solid #f0f2f5;
  cursor: pointer;
}

.latest-item:last-child {
  border-bottom: none;
}

.latest-item:hover {
  background: #f7fafd;
}

.latest-item .seq {
  color: #0096e0;
  font-weight: 600;
  width: 60px;
  flex-shrink: 0;
}

.latest-item .t {
  flex: 1;
  min-width: 0;
  color: #1c3d5a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.latest-item .time {
  color: #98a6b7;
  font-size: 12px;
  flex-shrink: 0;
}
</style>
