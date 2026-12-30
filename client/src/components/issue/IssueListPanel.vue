<template>
  <div class="issue-panel">
    <!-- 筛选条 -->
    <div class="filter-bar bc-card">
      <div class="filters">
        <el-select v-model="filters.type" placeholder="问题类型：全部" clearable style="width: 130px" @change="reload">
          <el-option v-for="t in ISSUE_TYPES" :key="t" :label="t" :value="t" />
        </el-select>
        <el-select v-model="filters.status" placeholder="状态：全部" clearable style="width: 120px" @change="reload">
          <el-option v-for="s in STATUS_TYPES" :key="s" :label="s" :value="s" />
        </el-select>
        <el-select v-model="filters.severity" placeholder="严重程度：全部" clearable style="width: 130px" @change="reload">
          <el-option v-for="s in SEVERITY_TYPES" :key="s" :label="severityLabel(s)" :value="s" />
        </el-select>
        <el-select v-model="filters.workStatus" placeholder="工作状态：全部" clearable style="width: 130px" @change="reload">
          <el-option v-for="s in WORK_STATUS_TYPES" :key="s" :label="s" :value="s" />
        </el-select>
        <el-select
          v-model="filters.assigneeId"
          placeholder="处理人：全部"
          clearable
          filterable
          style="width: 130px"
          @change="reload"
        >
          <el-option v-for="m in members" :key="m.id" :label="m.displayName" :value="m.id" />
        </el-select>
        <el-select
          v-model="filters.reporterId"
          placeholder="提交人：全部"
          clearable
          filterable
          style="width: 130px"
          @change="reload"
        >
          <el-option v-for="m in members" :key="m.id" :label="m.displayName" :value="m.id" />
        </el-select>
        <el-input
          v-model="filters.keyword"
          placeholder="搜索标题 / 编号 / 内容"
          clearable
          style="width: 200px"
          @keyup.enter="reload"
          @clear="reload"
        >
          <template #append>
            <el-button :icon="Search" @click="reload" />
          </template>
        </el-input>
      </div>
      <el-button type="primary" :icon="Plus" @click="createVisible = true">提交问题</el-button>
    </div>

    <!-- 表格 -->
    <div class="bc-card table-card" v-loading="loading">
      <el-table :data="rows" stripe @row-click="openDetail" row-class-name="issue-row" @sort-change="onSortChange">
        <el-table-column label="编号" width="80" prop="seq" sortable="custom">
          <template #default="{ row }"><span class="seq">#{{ row.seq }}</span></template>
        </el-table-column>
        <el-table-column label="类型" width="90" prop="type" sortable="custom">
          <template #default="{ row }"><TypeTag :value="row.type" /></template>
        </el-table-column>
        <el-table-column label="标题" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="row-title">{{ row.title }}</span>
            <el-tooltip v-if="row.attachmentCount" content="含附件">
              <el-icon class="att-icon"><Paperclip /></el-icon>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90" prop="status" sortable="custom">
          <template #default="{ row }"><StatusTag :value="row.status" /></template>
        </el-table-column>
        <el-table-column label="严重程度" width="120" prop="severity" sortable="custom">
          <template #default="{ row }"><SeverityTag :value="row.severity" /></template>
        </el-table-column>
        <el-table-column label="工作状态" width="120" prop="workStatus" sortable="custom">
          <template #default="{ row }"><WorkStatusTag :value="row.workStatus" /></template>
        </el-table-column>
        <el-table-column label="处理人" width="90">
          <template #default="{ row }">{{ row.assigneeName || '未指派' }}</template>
        </el-table-column>
        <el-table-column v-if="appConfig.showPlanDueDates" label="计划日期" width="100">
          <template #default="{ row }">{{ formatDate(row.planDate) || '—' }}</template>
        </el-table-column>
        <el-table-column v-if="appConfig.showPlanDueDates" label="截止日期" width="100">
          <template #default="{ row }">{{ formatDate(row.dueDate) || '—' }}</template>
        </el-table-column>
        <el-table-column label="创建人" width="90">
          <template #default="{ row }">{{ row.reporterName || '—' }}</template>
        </el-table-column>
        <el-table-column v-if="appConfig.showUpdatedTime" label="修改时间" width="150" prop="updatedAt" sortable="custom">
          <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="创建时间" width="150" prop="createdAt" sortable="custom">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <template #empty>
          <el-empty description="暂无问题" :image-size="90" />
        </template>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @current-change="load"
          @size-change="reload"
        />
      </div>
    </div>

    <CreateIssueDialog
      v-model="createVisible"
      :project-id="projectId"
      :members="members"
      :max-size-mb="maxSizeMb"
      @created="load"
    />

    <IssueDrawer
      v-model="drawerVisible"
      :issue-id="activeIssueId"
      :members="members"
      :max-size-mb="maxSizeMb"
      @changed="load"
    />
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { Search, Plus } from '@element-plus/icons-vue'
import StatusTag from '../StatusTag.vue'
import SeverityTag from '../SeverityTag.vue'
import WorkStatusTag from '../WorkStatusTag.vue'
import TypeTag from '../TypeTag.vue'
import CreateIssueDialog from './CreateIssueDialog.vue'
import IssueDrawer from './IssueDrawer.vue'
import { listIssues, getSettings } from '../../api'
import { appConfig } from '../../utils/appConfig'
import {
  STATUS_TYPES, SEVERITY_TYPES, severityLabel, WORK_STATUS_TYPES, ISSUE_TYPES,
  formatDate, formatDateTime
} from '../../utils/format'

const props = defineProps({
  projectId: { type: [Number, String], required: true },
  view: { type: String, default: 'all' },
  members: { type: Array, default: () => [] }
})

const rows = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const createVisible = ref(false)
const drawerVisible = ref(false)
const activeIssueId = ref(null)
const maxSizeMb = ref(10)

const filters = reactive({
  type: null,
  status: null,
  severity: null,
  workStatus: null,
  assigneeId: null,
  reporterId: null,
  keyword: ''
})

// 列排序：prop 即后端 sortBy 白名单键，order 映射 asc/desc；取消排序回默认编号倒序
const sort = reactive({ by: null, order: null })

// 请求序号防竞态：快速筛选/翻页时丢弃先发后至的旧响应
let loadSeq = 0

async function load() {
  if (!props.projectId) return
  const seq = ++loadSeq
  loading.value = true
  try {
    const data = await listIssues(props.projectId, {
      view: props.view,
      page: page.value,
      pageSize: pageSize.value,
      type: filters.type || undefined,
      status: filters.status || undefined,
      severity: filters.severity || undefined,
      workStatus: filters.workStatus || undefined,
      assigneeId: filters.assigneeId || undefined,
      reporterId: filters.reporterId || undefined,
      keyword: filters.keyword.trim() || undefined,
      sortBy: sort.by || undefined,
      sortOrder: sort.order || undefined
    })
    if (seq !== loadSeq) return
    rows.value = data.list || []
    total.value = data.total || 0
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function reload() {
  page.value = 1
  load()
}

function onSortChange({ prop, order }) {
  sort.by = order ? prop : null
  sort.order = order === 'ascending' ? 'asc' : order === 'descending' ? 'desc' : null
  reload()
}

function openDetail(row) {
  activeIssueId.value = row.id
  drawerVisible.value = true
}

watch(() => [props.projectId, props.view], reload)

onMounted(async () => {
  load()
  try {
    const s = await getSettings()
    maxSizeMb.value = s.maxAttachmentSizeMb || 10
  } catch {
    /* 默认 */
  }
})
</script>

<style scoped>
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  padding: 14px 16px;
}

.filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

.table-card {
  padding: 10px 14px 16px;
}

.seq {
  font-family: var(--bc-mono);
  color: var(--bc-ink-3);
  font-size: 12.5px;
  font-weight: 600;
}

.row-title {
  color: var(--bc-ink);
  font-weight: 500;
  cursor: pointer;
}

.row-title:hover {
  color: var(--bc-accent-text);
}

.att-icon {
  color: var(--bc-ink-3);
  margin-left: 5px;
  vertical-align: -2px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  max-width: 100%;
  overflow-x: auto;
}

@media (max-width: 900px) {
  .pager {
    justify-content: flex-start;
  }
}

:deep(.issue-row) {
  cursor: pointer;
}
</style>
