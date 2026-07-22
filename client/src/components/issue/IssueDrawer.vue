<template>
  <el-drawer
    :model-value="modelValue"
    size="50%"
    :with-header="false"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
    @open="load"
  >
    <div v-loading="loading" class="drawer-body">
      <template v-if="issue">
        <!-- 顶部操作区 -->
        <div class="drawer-top">
          <div class="actions">
            <el-button size="small" :icon="ChatDotRound" @click="goComment">评论</el-button>
            <el-button v-if="canAssign" size="small" :icon="Position" @click="assignVisible = true">
              {{ issue.assigneeId ? '转交' : '指派' }}
            </el-button>
            <el-button v-if="canStart" size="small" type="primary" plain :icon="VideoPlay" @click="doStart">
              开始工作
            </el-button>
            <el-button v-if="canComplete" size="small" type="success" :icon="CircleCheck" @click="doComplete">
              完成
            </el-button>
            <template v-if="canReview">
              <el-button size="small" type="success" :icon="Select" @click="doReview(true)">审核通过</el-button>
              <el-button size="small" type="danger" plain :icon="RefreshLeft" @click="doReview(false)">打回</el-button>
            </template>
            <el-button v-if="canClose" size="small" type="info" plain :icon="FolderChecked" @click="doClose">
              关闭
            </el-button>
            <el-button v-if="canEdit" size="small" text type="primary" :icon="EditPen" @click="openEdit">编辑</el-button>
            <el-button v-if="isAdmin" size="small" type="danger" plain :icon="Delete" @click="doDelete">删除</el-button>
          </div>
          <el-icon class="close-btn" @click="$emit('update:modelValue', false)"><Close /></el-icon>
        </div>

        <div class="drawer-scroll">
          <!-- 标题区 -->
          <div class="title-block">
            <div class="id-line">
              <span class="seq">#{{ issue.seq }}</span>
              <TypeTag :value="issue.type" />
              <StatusTag :value="issue.status" />
              <SeverityTag :value="issue.severity" />
              <WorkStatusTag :value="issue.workStatus" />
            </div>
            <h2 class="title">{{ issue.title }}</h2>
            <div class="sub">
              <span>{{ issue.reporterName }} 提交于 {{ formatDateTime(issue.createdAt) }}</span>
              <span v-if="issue.updatedByName">最近由 {{ issue.updatedByName }} 修改</span>
            </div>
          </div>

          <!-- 描述 -->
          <div class="section">
            <div class="sec-title">描述</div>
            <div v-if="issue.description" class="pre-wrap desc">{{ issue.description }}</div>
            <div v-else class="empty-text">暂无描述</div>
          </div>

          <!-- 字段面板 -->
          <div class="section">
            <div class="sec-title">字段</div>
            <div class="field-grid">
              <div class="field"><span class="k">所属项目</span><span class="v">{{ issue.projectName }}</span></div>
              <div class="field"><span class="k">提交人</span><span class="v">{{ issue.reporterName }}</span></div>
              <div class="field"><span class="k">处理人</span><span class="v">{{ issue.assigneeName || '未指派' }}</span></div>
              <div class="field"><span class="k">计划日期</span><span class="v">{{ formatDate(issue.planDate) || '—' }}</span></div>
              <div class="field"><span class="k">截止日期</span><span class="v">{{ formatDate(issue.dueDate) || '—' }}</span></div>
              <div class="field"><span class="k">修改时间</span><span class="v">{{ formatDateTime(issue.updatedAt) }}</span></div>
            </div>
          </div>

          <!-- 图片（直接预览） -->
          <div v-if="imageAttachments.length" class="section">
            <div class="sec-title">图片（{{ imageAttachments.length }}）</div>
            <div class="img-gallery">
              <div v-for="(att, i) in imageAttachments" :key="att.id" class="g-item">
                <el-image
                  :src="att.url"
                  :preview-src-list="imageUrls"
                  :initial-index="i"
                  fit="cover"
                  class="g-thumb"
                  preview-teleported
                />
                <div class="g-meta" :title="att.filename">{{ att.filename }}</div>
                <div class="g-ops">
                  <el-button size="small" text :icon="Download" @click="download(att)" />
                  <el-popconfirm
                    v-if="canDeleteAttachment(att)"
                    title="确定删除该图片？"
                    @confirm="removeAttachment(att)"
                  >
                    <template #reference>
                      <el-button size="small" text type="danger" :icon="Delete" />
                    </template>
                  </el-popconfirm>
                </div>
              </div>
            </div>
          </div>

          <!-- 附件 -->
          <div class="section">
            <div class="sec-title">
              附件（{{ fileAttachments.length }}）
              <el-upload :auto-upload="false" :show-file-list="false" multiple :on-change="onUpload">
                <el-button size="small" text type="primary" :icon="Paperclip">上传附件</el-button>
              </el-upload>
            </div>
            <div v-if="fileAttachments.length" class="attach-list">
              <div v-for="att in fileAttachments" :key="att.id" class="attach-item">
                <div class="file-icon"><el-icon :size="22"><Document /></el-icon></div>
                <div class="attach-main">
                  <div class="aname" :title="att.filename">{{ att.filename }}</div>
                  <div class="ameta">{{ formatSize(att.size) }} · {{ att.uploadedByName }} · {{ formatDate(att.createdAt) }}</div>
                </div>
                <el-button size="small" text :icon="Download" @click="download(att)" />
                <el-popconfirm
                  v-if="canDeleteAttachment(att)"
                  title="确定删除该附件？"
                  @confirm="removeAttachment(att)"
                >
                  <template #reference>
                    <el-button size="small" text type="danger" :icon="Delete" />
                  </template>
                </el-popconfirm>
              </div>
            </div>
            <div v-else class="empty-text">暂无附件</div>
          </div>

          <!-- 评论 / 日志 -->
          <div class="section">
            <el-tabs v-model="bottomTab">
              <el-tab-pane :label="`评论（${comments.length}）`" name="comments">
                <div v-if="comments.length" class="comment-list">
                  <div v-for="c in comments" :key="c.id" class="comment">
                    <el-avatar :size="30" class="cavatar">{{ (c.displayName || '?').charAt(0) }}</el-avatar>
                    <div class="cbody">
                      <div class="chead">
                        <span class="cname">{{ c.displayName }}</span>
                        <span class="ctime">{{ formatDateTime(c.createdAt) }}</span>
                      </div>
                      <div class="ccontent pre-wrap">{{ c.content }}</div>
                    </div>
                  </div>
                </div>
                <div v-else class="empty-text">暂无评论</div>
                <div class="comment-input">
                  <el-input
                    v-model="commentText"
                    type="textarea"
                    :rows="2"
                    maxlength="2000"
                    placeholder="写下你的评论…"
                  />
                  <el-button type="primary" :disabled="!commentText.trim()" :loading="commenting" @click="postComment">
                    发表
                  </el-button>
                </div>
              </el-tab-pane>
              <el-tab-pane :label="`操作日志（${logs.length}）`" name="logs">
                <el-timeline v-if="logs.length" class="log-timeline">
                  <el-timeline-item
                    v-for="l in logs"
                    :key="l.id"
                    :timestamp="formatDateTime(l.createdAt)"
                    placement="top"
                  >
                    <span class="log-user">{{ l.displayName }}</span>
                    <span class="log-action">{{ l.action }}</span>
                    <span v-if="l.detail" class="log-detail">{{ l.detail }}</span>
                  </el-timeline-item>
                </el-timeline>
                <div v-else class="empty-text">暂无日志</div>
              </el-tab-pane>
            </el-tabs>
          </div>
        </div>
      </template>
    </div>

    <!-- 指派 / 转交 -->
    <el-dialog v-model="assignVisible" :title="issue?.assigneeId ? '转交问题' : '指派处理人'" width="380px" append-to-body>
      <el-select v-model="assignTarget" placeholder="选择项目成员" style="width: 100%">
        <el-option v-for="m in members" :key="m.id" :label="m.displayName" :value="m.id" />
      </el-select>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!assignTarget" :loading="acting" @click="doAssign">确定</el-button>
      </template>
    </el-dialog>

    <!-- 编辑问题 -->
    <el-dialog v-model="editVisible" title="编辑问题" width="560px" append-to-body :close-on-click-modal="false">
      <el-form :model="editForm" label-width="90px">
        <el-form-item label="标题" required>
          <el-input v-model="editForm.title" maxlength="200" show-word-limit />
        </el-form-item>
        <el-form-item label="问题类型">
          <el-select v-model="editForm.type" style="width: 200px">
            <el-option v-for="t in ISSUE_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="严重程度">
          <el-radio-group v-model="editForm.severity">
            <el-radio-button v-for="s in SEVERITY_TYPES" :key="s" :value="s">{{ s }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="editForm.description" type="textarea" :rows="5" maxlength="2000" show-word-limit />
        </el-form-item>
        <el-form-item label="计划日期">
          <el-date-picker v-model="editForm.planDate" type="date" value-format="YYYY-MM-DD" style="width: 200px" />
        </el-form-item>
        <el-form-item label="截止日期">
          <el-date-picker v-model="editForm.dueDate" type="date" value-format="YYYY-MM-DD" style="width: 200px" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="doEdit">保存</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<script setup>
import { computed, inject, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ChatDotRound, Position, VideoPlay, CircleCheck, Select, RefreshLeft,
  FolderChecked, EditPen, Paperclip, Download, Delete
} from '@element-plus/icons-vue'
import StatusTag from '../StatusTag.vue'
import SeverityTag from '../SeverityTag.vue'
import WorkStatusTag from '../WorkStatusTag.vue'
import TypeTag from '../TypeTag.vue'
import {
  getIssue, updateIssue, addComment, startIssue, completeIssue,
  reviewIssue, assignIssue, closeIssue, deleteIssue, uploadAttachments, deleteAttachment,
  getSettings
} from '../../api'
import http from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import {
  ISSUE_TYPES, SEVERITY_TYPES, formatDate, formatDateTime, formatSize,
  isImageMime, isForbiddenFile
} from '../../utils/format'

const props = defineProps({
  modelValue: Boolean,
  issueId: { type: [Number, String], default: null },
  members: { type: Array, default: () => [] },
  maxSizeMb: { type: Number, default: 10 }
})
const emit = defineEmits(['update:modelValue', 'changed'])

const auth = useAuthStore()

// 项目详情页提供的角标刷新（新建/指派/转交后同步"分配给我"数字）
const reloadProject = inject('reloadProject', () => {})

const loading = ref(false)
const acting = ref(false)
const issue = ref(null)
const comments = ref([])
const logs = ref([])
const attachments = ref([])
const bottomTab = ref('comments')
const commentText = ref('')
const commenting = ref(false)

const assignVisible = ref(false)
const assignTarget = ref(null)

const editVisible = ref(false)
const editForm = reactive({ title: '', type: '', severity: '', description: '', planDate: null, dueDate: null })

// 附件大小上限：优先取后台配置，保证任意入口打开的抽屉都一致
const localMaxSizeMb = ref(props.maxSizeMb)
onMounted(async () => {
  try {
    const s = await getSettings()
    localMaxSizeMb.value = s.maxAttachmentSizeMb || 10
  } catch {
    /* 用默认值 */
  }
})

const me = computed(() => auth.user)
const isAdmin = computed(() => auth.isAdmin)
const isReporter = computed(() => issue.value && issue.value.reporterId === me.value?.id)
const isAssignee = computed(() => issue.value && issue.value.assigneeId && issue.value.assigneeId === me.value?.id)
const isMember = computed(() => props.members.some((m) => m.id === me.value?.id))

// 2026-07-22 收紧：转交/指派仅当前处理人或提交人（或 admin）可操作
const canAssign = computed(() => issue.value && (isAssignee.value || isReporter.value || isAdmin.value))
const canStart = computed(
  () => issue.value && (isAssignee.value || isAdmin.value) &&
    issue.value.workStatus === '未开始' && issue.value.status === '未解决'
)
const canComplete = computed(
  () => issue.value && (isAssignee.value || isAdmin.value) && issue.value.status === '未解决'
)
const canReview = computed(
  () => issue.value && (isReporter.value || isAdmin.value) && issue.value.status === '待审核'
)
const canClose = computed(
  () => issue.value && (isReporter.value || isAdmin.value) && issue.value.status !== '已关闭'
)
const canEdit = computed(() => issue.value && (isReporter.value || isAssignee.value || isAdmin.value))

// 图片与附件分区：图片走画廊预览，其余走文件列表
const imageAttachments = computed(() => attachments.value.filter((a) => isImageMime(a.mime, a.filename)))
const fileAttachments = computed(() => attachments.value.filter((a) => !isImageMime(a.mime, a.filename)))
const imageUrls = computed(() => imageAttachments.value.map((a) => a.url))

async function load() {
  if (!props.issueId) return
  loading.value = true
  bottomTab.value = 'comments'
  commentText.value = ''
  try {
    const data = await getIssue(props.issueId)
    issue.value = data.issue
    comments.value = data.comments || []
    logs.value = data.logs || []
    attachments.value = data.attachments || []
  } finally {
    loading.value = false
  }
}

function refresh() {
  emit('changed')
  reloadProject()
  load()
}

function goComment() {
  bottomTab.value = 'comments'
}

async function doStart() {
  acting.value = true
  try {
    await startIssue(issue.value.id)
    ElMessage.success('已开始工作')
    refresh()
  } finally {
    acting.value = false
  }
}

async function doComplete() {
  await ElMessageBox.confirm('确认标记完成并提交审核？', '完成问题', { type: 'warning' })
  acting.value = true
  try {
    await completeIssue(issue.value.id)
    ElMessage.success('已提交审核')
    refresh()
  } finally {
    acting.value = false
  }
}

async function doReview(approved) {
  let comment = ''
  if (!approved) {
    const { value } = await ElMessageBox.prompt('请输入打回原因（可选）', '审核打回', {
      confirmButtonText: '打回',
      cancelButtonText: '取消',
      inputPlaceholder: '补充说明…',
      inputValidator: () => true
    })
    comment = value || ''
  }
  acting.value = true
  try {
    await reviewIssue(issue.value.id, approved, comment)
    ElMessage.success(approved ? '审核通过，问题已解决' : '已打回')
    refresh()
  } finally {
    acting.value = false
  }
}

async function doClose() {
  await ElMessageBox.confirm('确认关闭该问题？', '关闭问题', { type: 'warning' })
  acting.value = true
  try {
    await closeIssue(issue.value.id)
    ElMessage.success('问题已关闭')
    refresh()
  } finally {
    acting.value = false
  }
}

// 彻底删除（仅管理员）：评论、日志、附件一并清除，不可恢复
async function doDelete() {
  await ElMessageBox.confirm(
    `彻底删除问题 #${issue.value.seq}「${issue.value.title}」？评论、日志、附件将一并删除，且不可恢复！`,
    '彻底删除问题',
    { type: 'error', confirmButtonText: '彻底删除', cancelButtonText: '取消' }
  )
  acting.value = true
  try {
    await deleteIssue(issue.value.id)
    ElMessage.success('问题已彻底删除')
    emit('update:modelValue', false)
    emit('changed')
    reloadProject()
  } finally {
    acting.value = false
  }
}

async function doAssign() {
  acting.value = true
  try {
    await assignIssue(issue.value.id, assignTarget.value)
    ElMessage.success('指派成功')
    assignVisible.value = false
    assignTarget.value = null
    refresh()
  } finally {
    acting.value = false
  }
}

function openEdit() {
  editForm.title = issue.value.title
  editForm.type = issue.value.type
  editForm.severity = issue.value.severity
  editForm.description = issue.value.description || ''
  editForm.planDate = issue.value.planDate ? formatDate(issue.value.planDate) : null
  editForm.dueDate = issue.value.dueDate ? formatDate(issue.value.dueDate) : null
  editVisible.value = true
}

async function doEdit() {
  if (!editForm.title.trim()) {
    ElMessage.warning('标题不能为空')
    return
  }
  acting.value = true
  try {
    await updateIssue(issue.value.id, {
      title: editForm.title,
      type: editForm.type,
      severity: editForm.severity,
      description: editForm.description,
      planDate: editForm.planDate || null,
      dueDate: editForm.dueDate || null
    })
    ElMessage.success('已保存')
    editVisible.value = false
    refresh()
  } finally {
    acting.value = false
  }
}

async function postComment() {
  commenting.value = true
  try {
    await addComment(issue.value.id, commentText.value.trim())
    commentText.value = ''
    refresh()
  } finally {
    commenting.value = false
  }
}

async function onUpload(file) {
  const raw = file.raw
  if (!raw) return
  if (isForbiddenFile(raw.name)) {
    ElMessage.error(`「${raw.name}」为禁止上传的文件类型`)
    return
  }
  if (raw.size > localMaxSizeMb.value * 1024 * 1024) {
    ElMessage.error(`「${raw.name}」超过 ${localMaxSizeMb.value}MB 大小限制`)
    return
  }
  try {
    await uploadAttachments(issue.value.id, [raw])
    ElMessage.success('附件上传成功')
    refresh()
  } catch {
    /* 拦截器已提示 */
  }
}

async function download(att) {
  try {
    const res = await http.get(`/attachments/${att.id}/download`, { responseType: 'blob' })
    const url = URL.createObjectURL(new Blob([res]))
    const a = document.createElement('a')
    a.href = url
    a.download = att.filename
    a.click()
    URL.revokeObjectURL(url)
  } catch {
    ElMessage.error('下载失败')
  }
}

function canDeleteAttachment(att) {
  return isAdmin.value || att.uploadedByName === me.value?.displayName
}

async function removeAttachment(att) {
  try {
    await deleteAttachment(att.id)
    ElMessage.success('附件已删除')
    refresh()
  } catch {
    /* 拦截器已提示 */
  }
}
</script>

<style scoped>
.drawer-body {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.drawer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  border-bottom: 1px solid #eef1f5;
  background: #fafcff;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.close-btn {
  cursor: pointer;
  color: #98a6b7;
  font-size: 18px;
}

.close-btn:hover {
  color: #33475b;
}

.drawer-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px 30px;
}

.title-block .id-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.seq {
  font-size: 20px;
  font-weight: 700;
  color: #0096e0;
}

.title {
  margin: 8px 0 6px;
  font-size: 20px;
  color: #1c3d5a;
  line-height: 1.4;
}

.sub {
  color: #98a6b7;
  font-size: 12px;
  display: flex;
  gap: 16px;
}

.section {
  margin-top: 22px;
}

.sec-title {
  font-size: 14px;
  font-weight: 600;
  color: #33475b;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.desc {
  background: #f8fafc;
  border-radius: 6px;
  padding: 12px 14px;
  color: #33475b;
  font-size: 14px;
}

.empty-text {
  color: #b8c6d4;
  font-size: 13px;
}

.field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 24px;
}

.field {
  display: flex;
  font-size: 13px;
}

.field .k {
  width: 76px;
  color: #98a6b7;
  flex-shrink: 0;
}

.field .v {
  color: #33475b;
}

.attach-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 图片画廊 */
.img-gallery {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.g-item {
  width: 120px;
}

.g-thumb {
  width: 120px;
  height: 120px;
  border-radius: 6px;
  border: 1px solid #eef1f5;
  cursor: zoom-in;
  display: block;
}

.g-meta {
  font-size: 12px;
  color: #98a6b7;
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.g-ops {
  display: flex;
  gap: 2px;
}

.attach-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid #eef1f5;
  border-radius: 6px;
}

.thumb {
  width: 44px;
  height: 44px;
  border-radius: 4px;
  flex-shrink: 0;
  cursor: zoom-in;
}

.file-icon {
  width: 44px;
  height: 44px;
  border-radius: 4px;
  background: #eef4fa;
  color: #0096e0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.attach-main {
  flex: 1;
  min-width: 0;
}

.aname {
  font-size: 13px;
  color: #33475b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ameta {
  font-size: 12px;
  color: #98a6b7;
  margin-top: 2px;
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 14px;
}

.comment {
  display: flex;
  gap: 10px;
}

.cavatar {
  background: #0096e0;
  color: #fff;
  flex-shrink: 0;
  font-size: 13px;
}

.chead {
  display: flex;
  gap: 10px;
  align-items: baseline;
}

.cname {
  font-size: 13px;
  font-weight: 600;
  color: #33475b;
}

.ctime {
  font-size: 12px;
  color: #b8c6d4;
}

.ccontent {
  margin-top: 4px;
  font-size: 13px;
  color: #33475b;
  background: #f8fafc;
  border-radius: 6px;
  padding: 8px 12px;
}

.comment-input {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}

.log-timeline {
  padding-left: 4px;
}

.log-user {
  font-weight: 600;
  color: #33475b;
  margin-right: 6px;
}

.log-action {
  color: #0096e0;
  margin-right: 6px;
}

.log-detail {
  color: #7a8ba0;
  font-size: 13px;
}
</style>
