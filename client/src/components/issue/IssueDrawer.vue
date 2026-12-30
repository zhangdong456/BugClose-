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
            <el-button v-if="canAssign" size="small" :icon="Position" :disabled="acting" @click="openAssign">
              {{ assignLabel }}
            </el-button>
            <el-button v-if="canStart" size="small" type="primary" plain :icon="VideoPlay" :disabled="acting" @click="doStart">
              开始工作
            </el-button>
            <el-button v-if="canPause" size="small" type="warning" plain :icon="VideoPause" :disabled="acting" @click="doPause">
              暂停工作
            </el-button>
            <el-button v-if="canComplete" size="small" type="success" :icon="CircleCheck" :disabled="acting" @click="doComplete">
              完成
            </el-button>
            <template v-if="canReview">
              <el-button size="small" type="success" :icon="Select" :disabled="acting" @click="doReview(true)">审核通过</el-button>
              <el-button size="small" type="danger" plain :icon="RefreshLeft" :disabled="acting" @click="doReview(false)">打回</el-button>
            </template>
            <el-button v-if="canClose" size="small" type="info" plain :icon="FolderChecked" :disabled="acting" @click="doClose">
              关闭
            </el-button>
            <el-button v-if="canReopen" size="small" type="primary" plain :icon="RefreshLeft" :loading="acting" :disabled="acting" @click="doReopen">
              重新开启
            </el-button>
            <el-button v-if="canEdit" size="small" text type="primary" :icon="EditPen" :disabled="acting" @click="openEdit">编辑</el-button>
            <el-button v-if="isAdmin" size="small" type="danger" plain :icon="Delete" :disabled="acting" @click="doDelete">删除</el-button>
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
              <div v-if="appConfig.showPlanDueDates" class="field"><span class="k">计划日期</span><span class="v">{{ formatDate(issue.planDate) || '—' }}</span></div>
              <div v-if="appConfig.showPlanDueDates" class="field"><span class="k">截止日期</span><span class="v">{{ formatDate(issue.dueDate) || '—' }}</span></div>
              <div class="field"><span class="k">创建时间</span><span class="v">{{ formatDateTime(issue.createdAt) }}</span></div>
              <div v-if="appConfig.showUpdatedTime" class="field"><span class="k">修改时间</span><span class="v">{{ formatDateTime(issue.updatedAt) }}</span></div>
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
    <el-dialog v-model="assignVisible" :title="assignLabel + '问题'" width="380px" append-to-body>
      <p v-if="issue && issue.status !== '未解决'" class="assign-tip">
        确定后，问题将从「{{ issue.status }}」恢复为「未解决」，由所选成员重新处理。
      </p>
      <el-select v-model="assignTarget" placeholder="选择项目成员" style="width: 100%">
        <el-option v-for="m in members" :key="m.id" :label="m.displayName" :value="m.id" />
      </el-select>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!assignTarget" :loading="acting" @click="doAssign">{{ canReopen ? '确认转交并重开' : '确定' }}</el-button>
      </template>
    </el-dialog>

    <!-- 编辑问题 -->
    <el-dialog v-model="editVisible" title="编辑问题" width="640px" append-to-body :close-on-click-modal="false" @closed="revokeNewEditImages">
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
            <el-radio-button v-for="s in SEVERITY_TYPES" :key="s" :value="s">{{ severityLabel(s) }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="editForm.description" type="textarea" :rows="5" maxlength="2000" show-word-limit />
        </el-form-item>
        <el-form-item v-if="appConfig.showPlanDueDates" label="计划日期">
          <el-date-picker v-model="editForm.planDate" type="date" value-format="YYYY-MM-DD" style="width: 200px" />
        </el-form-item>
        <el-form-item v-if="appConfig.showPlanDueDates" label="截止日期">
          <el-date-picker v-model="editForm.dueDate" type="date" value-format="YYYY-MM-DD" style="width: 200px" />
        </el-form-item>
        <el-form-item label="附件">
          <div class="attach-area">
            <el-upload :auto-upload="false" :show-file-list="false" multiple :on-change="onEditPick">
              <el-button :icon="Paperclip" plain size="small">添加附件</el-button>
            </el-upload>
            <div class="tip">单个文件 ≤ {{ localMaxSizeMb }}MB；新附件点「保存」后上传</div>
            <ul v-if="fileAttachments.length" class="file-list">
              <li v-for="att in fileAttachments" :key="'old-' + att.id">
                <el-icon><Document /></el-icon>
                <span class="fname" :title="att.filename">{{ att.filename }}</span>
                <span class="fsize">{{ formatSize(att.size) }} · 已上传</span>
                <el-popconfirm
                  v-if="canDeleteAttachment(att)"
                  title="确定删除该附件？"
                  @confirm="removeAttachment(att)"
                >
                  <template #reference>
                    <el-icon class="rm" @click.stop><Close /></el-icon>
                  </template>
                </el-popconfirm>
              </li>
            </ul>
            <ul v-if="editFiles.length" class="file-list">
              <li v-for="(f, i) in editFiles" :key="'new-' + i">
                <el-icon><Document /></el-icon>
                <span class="fname" :title="f.name">{{ f.name }}</span>
                <span class="fsize">{{ formatSize(f.size) }} · 待上传</span>
                <el-icon class="rm" @click="editFiles.splice(i, 1)"><Close /></el-icon>
              </li>
            </ul>
          </div>
        </el-form-item>
        <el-form-item label="图片">
          <div
            class="img-drop-zone"
            :class="{ 'drag-over': editDragOver }"
            tabindex="0"
            @dragover.prevent="editDragOver = true"
            @dragleave.prevent="editDragOver = false"
            @drop.prevent="onEditDropImages"
            @paste="onEditPasteImages"
          >
            <div v-if="!editImageItems.length" class="drop-placeholder">
              <el-icon :size="26"><Picture /></el-icon>
              <div>将本地图片拖拽到这里，或</div>
              <el-upload :auto-upload="false" :show-file-list="false" multiple accept="image/*" :on-change="onEditPickImage">
                <el-button :icon="Plus" plain size="small">上传图片</el-button>
              </el-upload>
              <div class="tip">支持多张图片；单个 ≤ {{ localMaxSizeMb }}MB；点击此框后可直接 Ctrl+V 粘贴截图</div>
            </div>
            <template v-else>
              <div class="img-grid">
                <div
                  v-for="(img, i) in editImageItems"
                  :key="img.kind + '-' + (img.kind === 'old' ? img.att.id : img.key)"
                  class="img-item"
                  :class="{ 'img-dragging': editDragIndex === i }"
                  draggable="true"
                  :title="img.name + '（拖拽可排序，双击放大）'"
                  @dragstart="editDragIndex = i"
                  @dragend="editDragIndex = -1"
                  @dragover.prevent
                  @drop.prevent="onEditSort(i)"
                  @dblclick="openEditImgViewer(i)"
                >
                  <img :src="img.url" :alt="img.name" />
                  <el-popconfirm
                    v-if="img.kind === 'old' && canDeleteAttachment(img.att)"
                    title="确定删除该图片？"
                    @confirm="removeEditImage(i)"
                  >
                    <template #reference>
                      <el-icon class="img-rm" @click.stop><CircleCloseFilled /></el-icon>
                    </template>
                  </el-popconfirm>
                  <el-icon v-else-if="img.kind === 'new'" class="img-rm" @click.stop="removeEditImage(i)"><CircleCloseFilled /></el-icon>
                  <div class="img-order">{{ i + 1 }}</div>
                </div>
                <el-upload :auto-upload="false" :show-file-list="false" multiple accept="image/*" :on-change="onEditPickImage" class="img-add">
                  <div class="img-add-inner">
                    <el-icon :size="20"><Plus /></el-icon>
                    <span>继续添加</span>
                  </div>
                </el-upload>
              </div>
              <div class="tip">拖拽可排序，双击可放大查看。仅上传者或管理员可删除已上传图片。新图片点「保存」后上传，点击框内空白处可 Ctrl+V 继续粘贴。</div>
            </template>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="doEdit">保存</el-button>
      </template>

      <teleport to="body">
        <el-image-viewer
          v-if="editImgViewerVisible"
          :url-list="editImageItems.map((img) => img.url)"
          :initial-index="editImgViewerIndex"
          @close="editImgViewerVisible = false"
        />
      </teleport>
    </el-dialog>
  </el-drawer>
</template>

<script setup>
import { computed, inject, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ChatDotRound, Position, VideoPlay, VideoPause, CircleCheck, Select, RefreshLeft,
  FolderChecked, EditPen, Paperclip, Download, Delete, Picture, Plus, CircleCloseFilled
} from '@element-plus/icons-vue'
import StatusTag from '../StatusTag.vue'
import SeverityTag from '../SeverityTag.vue'
import WorkStatusTag from '../WorkStatusTag.vue'
import TypeTag from '../TypeTag.vue'
import {
  getIssue, updateIssue, addComment, startIssue, pauseIssue, completeIssue,
  reviewIssue, assignIssue, closeIssue, reopenIssue, deleteIssue, uploadAttachments, deleteAttachment,
  updateAttachmentOrder, getSettings
} from '../../api'
import http from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { appConfig } from '../../utils/appConfig'
import {
  ISSUE_TYPES, SEVERITY_TYPES, severityLabel, formatDate, formatDateTime, formatSize,
  isImageMime, isForbiddenFile
} from '../../utils/format'

const props = defineProps({
  modelValue: Boolean,
  issueId: { type: [Number, String], default: null },
  members: { type: Array, default: () => [] },
  maxSizeMb: { type: Number, default: null }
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
let originalFields = {}

// 编辑弹窗里的附件/图片队列（新文件先排队、保存时随问题一并上传）
const editFiles = ref([])
// 图片为「已上传 + 新排队」混合列表，可整体拖拽重排：{ kind:'old', att, name, url } | { kind:'new', key, raw, name, url }
const editImageItems = ref([])
const editDragOver = ref(false)
const editDragIndex = ref(-1)
let editImgKey = 0

// 编辑弹窗图片放大查看器（双击图片，原图查看 + 翻页）
const editImgViewerVisible = ref(false)
const editImgViewerIndex = ref(0)
function openEditImgViewer(i) {
  editImgViewerIndex.value = i
  editImgViewerVisible.value = true
}

// 附件大小上限：父组件已传入时直接复用避免重复请求，未传入（如概况页）时按需拉取
const localMaxSizeMb = ref(props.maxSizeMb || 10)
watch(() => props.maxSizeMb, (v) => {
  if (v) localMaxSizeMb.value = v
})
onMounted(async () => {
  if (props.maxSizeMb) return
  try {
    const s = await getSettings()
    localMaxSizeMb.value = s.maxAttachmentSizeMb || 10
  } catch {
    /* 用默认值 */
  }
})

function revokeNewEditImages() {
  editImageItems.value.forEach((img) => {
    if (img.kind === 'new') URL.revokeObjectURL(img.url)
  })
}

onUnmounted(revokeNewEditImages)

const me = computed(() => auth.user)
const isAdmin = computed(() => auth.isAdmin)
const isReporter = computed(() => issue.value && issue.value.reporterId === me.value?.id)
const isAssignee = computed(() => issue.value && issue.value.assigneeId && issue.value.assigneeId === me.value?.id)
const isMember = computed(() => props.members.some((m) => m.id === me.value?.id))

// 已关闭问题转交即重开，沿用单独重开时的权限。
const canAssign = computed(() => issue.value && (isReporter.value || isAdmin.value ||
  (isAssignee.value && issue.value.status !== '已关闭')))
const assignLabel = computed(() => {
  if (issue.value?.status === '已关闭') return '转交并重开'
  return issue.value?.assigneeId ? '转交' : '指派'
})
const canComplete = computed(() => issue.value && (isAssignee.value || isAdmin.value) &&
  (issue.value.status === '未解决' || issue.value.hasLegacyTransfer === true))
const canStart = computed(
  () => canComplete.value && issue.value.workStatus === '未开始'
)
// 暂停：进行中 → 未开始（与 canStart 互斥，出现在原「开始工作」位置）
const canPause = computed(
  () => issue.value && (isAssignee.value || isAdmin.value) && issue.value.workStatus === '进行中'
)
const canReview = computed(
  () => issue.value && (isReporter.value || isAdmin.value) && issue.value.status === '待审核'
)
const canClose = computed(
  () => issue.value && (isReporter.value || isAdmin.value) && issue.value.status !== '已关闭'
)
const canReopen = computed(
  () => issue.value && (isReporter.value || isAdmin.value) && issue.value.status === '已关闭'
)
const canEdit = computed(() => issue.value && (isMember.value || isAdmin.value))

// 图片与附件分区：图片走画廊预览，其余走文件列表
const imageAttachments = computed(() => attachments.value.filter((a) => isImageMime(a.mime, a.filename)))
const fileAttachments = computed(() => attachments.value.filter((a) => !isImageMime(a.mime, a.filename)))
const imageUrls = computed(() => imageAttachments.value.map((a) => a.url))

let loadSeq = 0

async function load() {
  if (!props.issueId) return
  const seq = ++loadSeq
  // 切换不同问题时先清旧数据，防止接口失败或加载中闪现上一条问题
  if (issue.value && String(issue.value.id) !== String(props.issueId)) {
    issue.value = null
    comments.value = []
    logs.value = []
    attachments.value = []
  }
  loading.value = true
  bottomTab.value = 'comments'
  commentText.value = ''
  try {
    const data = await getIssue(props.issueId)
    if (seq !== loadSeq) return
    issue.value = data.issue
    comments.value = data.comments || []
    logs.value = data.logs || []
    attachments.value = data.attachments || []
  } finally {
    if (seq === loadSeq) loading.value = false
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

async function doPause() {
  acting.value = true
  try {
    await pauseIssue(issue.value.id)
    ElMessage.success('已暂停工作')
    refresh()
  } finally {
    acting.value = false
  }
}

async function doComplete() {
  try {
    await ElMessageBox.confirm('确认标记完成并提交审核？', '完成问题', { type: 'warning' })
  } catch {
    return
  }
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
    try {
      const { value } = await ElMessageBox.prompt('请输入打回原因（可选）', '审核打回', {
        confirmButtonText: '打回',
        cancelButtonText: '取消',
        inputPlaceholder: '补充说明…',
        inputValidator: () => true
      })
      comment = value || ''
    } catch {
      return
    }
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
  try {
    await ElMessageBox.confirm('确认关闭该问题？', '关闭问题', { type: 'warning' })
  } catch {
    return
  }
  acting.value = true
  try {
    await closeIssue(issue.value.id)
    ElMessage.success('问题已关闭')
    refresh()
  } finally {
    acting.value = false
  }
}

async function doReopen() {
  acting.value = true
  try {
    await reopenIssue(issue.value.id)
    ElMessage.success('问题已重新开启，可继续编辑和指派')
    refresh()
  } finally {
    acting.value = false
  }
}

// 彻底删除（仅管理员）：评论、日志、附件一并清除，不可恢复
async function doDelete() {
  try {
    await ElMessageBox.confirm(
      `彻底删除问题 #${issue.value.seq}「${issue.value.title}」？评论、日志、附件将一并删除，且不可恢复！`,
      '彻底删除问题',
      { type: 'error', confirmButtonText: '彻底删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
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

function openAssign() {
  assignTarget.value = null
  assignVisible.value = true
}

async function doAssign() {
  acting.value = true
  try {
    const { id, status, assigneeId } = issue.value
    await assignIssue(id, assignTarget.value, status, assigneeId)
    ElMessage.success(status === '已关闭' ? '已重新开启并转交' : '指派成功')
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
  editForm.planDate = issue.value.planDate || null
  editForm.dueDate = issue.value.dueDate || null
  originalFields = { ...editForm }
  editFiles.value = []
  editImageItems.value.forEach((img) => { if (img.kind === 'new') URL.revokeObjectURL(img.url) })
  // 已上传图片进入可编辑列表（可重排/删除），与详情画廊同顺序
  editImageItems.value = imageAttachments.value.map((att) => ({
    kind: 'old', att, name: att.filename, url: att.url
  }))
  editDragOver.value = false
  editDragIndex.value = -1
  editImgViewerVisible.value = false
  editVisible.value = true
}

// ---------- 编辑弹窗：附件/图片队列 ----------

function checkRawFile(raw) {
  if (!raw) return false
  if (isForbiddenFile(raw.name)) {
    ElMessage.error(`「${raw.name}」为禁止上传的文件类型`)
    return false
  }
  if (raw.size > localMaxSizeMb.value * 1024 * 1024) {
    ElMessage.error(`「${raw.name}」超过 ${localMaxSizeMb.value}MB 大小限制`)
    return false
  }
  return true
}

function onEditPick(file) {
  if (checkRawFile(file.raw)) editFiles.value.push(file.raw)
}

function addEditImages(rawFiles) {
  for (const raw of rawFiles) {
    if (!raw) continue
    if (!(raw.type && raw.type.startsWith('image/')) && !isImageMime(null, raw.name)) {
      ElMessage.error(`「${raw.name}」不是图片文件`)
      continue
    }
    if (!checkRawFile(raw)) continue
    editImageItems.value.push({ kind: 'new', key: ++editImgKey, raw, name: raw.name, url: URL.createObjectURL(raw) })
  }
}

function onEditPickImage(file) {
  addEditImages([file.raw])
}

function onEditDropImages(e) {
  editDragOver.value = false
  addEditImages(Array.from(e.dataTransfer?.files || []))
}

function onEditPasteImages(e) {
  const items = Array.from(e.clipboardData?.items || [])
  const pasted = items
    .filter((it) => it.kind === 'file' && it.type && it.type.startsWith('image/'))
    .map((it) => it.getAsFile())
    .filter(Boolean)
  if (!pasted.length) return
  e.preventDefault()
  addEditImages(pasted)
}

function onEditSort(targetIndex) {
  const from = editDragIndex.value
  editDragIndex.value = -1
  if (from < 0 || from === targetIndex) return
  const [moved] = editImageItems.value.splice(from, 1)
  editImageItems.value.splice(targetIndex, 0, moved)
}

// 删除：新图片移出队列；已上传图片立即调接口删除（popconfirm 确认后触发）
async function removeEditImage(i) {
  const item = editImageItems.value[i]
  if (!item) return
  if (item.kind === 'new') {
    URL.revokeObjectURL(item.url)
    editImageItems.value.splice(i, 1)
    return
  }
  try {
    await deleteAttachment(item.att.id)
    ElMessage.success('图片已删除')
    editImageItems.value.splice(i, 1)
    refresh()
  } catch {
    /* 拦截器已提示 */
  }
}

async function doEdit() {
  if (!editForm.title.trim()) {
    ElMessage.warning('标题不能为空')
    return
  }
  acting.value = true
  try {
    // 只提交自己改过的字段。编辑期间其他成员修改的内容不应被旧表单覆盖。
    const changes = {}
    const original = {}
    for (const key of Object.keys(originalFields)) {
      const isDate = key === 'planDate' || key === 'dueDate'
      if (isDate && !appConfig.showPlanDueDates) continue
      const next = isDate ? editForm[key] || null : editForm[key]
      if (next === originalFields[key]) continue
      changes[key] = next
      original[key] = originalFields[key]
    }
    if (Object.keys(changes).length) {
      await updateIssue(issue.value.id, { ...changes, original })
    }
    // 附件队列随保存一并上传
    if (editFiles.value.length) {
      try {
        await uploadAttachments(issue.value.id, editFiles.value)
      } catch {
        ElMessage.warning('问题已保存，但部分附件上传失败，可在详情中重新上传')
      }
    }
    // 新图片按当前显示顺序上传，随后把「旧保留 + 新上传」的整体顺序持久化
    const newItems = editImageItems.value.filter((it) => it.kind === 'new')
    let newIds = []
    if (newItems.length) {
      try {
        const res = await uploadAttachments(issue.value.id, newItems.map((it) => it.raw))
        newIds = (res.attachments || []).map((a) => a.id)
      } catch {
        ElMessage.warning('问题已保存，但部分图片上传失败，可在详情中重新上传')
      }
    }
    const newIdQueue = [...newIds]
    const orderedIds = editImageItems.value
      .map((it) => (it.kind === 'old' ? it.att.id : newIdQueue.shift()))
      .filter((id) => Number.isInteger(id))
    const initialOldIds = imageAttachments.value.map((a) => a.id)
    const orderChanged =
      newIds.length > 0 ||
      orderedIds.length !== initialOldIds.length ||
      orderedIds.some((id, idx) => id !== initialOldIds[idx])
    if (orderedIds.length && orderChanged) {
      try {
        await updateAttachmentOrder(issue.value.id, orderedIds)
      } catch {
        ElMessage.warning('问题已保存，但图片顺序保存失败')
      }
    }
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
  if (isAdmin.value) return true
  if (att.uploadedBy !== undefined && att.uploadedBy !== null) {
    return att.uploadedBy === me.value?.id
  }
  return att.uploadedByName === me.value?.displayName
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
.assign-tip {
  margin: 0 0 12px;
  line-height: 1.6;
  color: var(--bc-ink-2);
}

.drawer-body {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bc-surface-warm);
}

.drawer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--bc-border);
  background: var(--bc-surface);
}

.actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--bc-border);
  background: var(--bc-canvas);
  cursor: pointer;
  color: var(--bc-ink-2);
  font-size: 15px;
  flex-shrink: 0;
  transition: background 0.16s ease, color 0.16s ease;
}

.close-btn:hover {
  background: var(--bc-hover);
  color: var(--bc-ink);
}

.drawer-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 32px;
}

.title-block .id-line {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.seq {
  font-family: var(--bc-mono);
  font-size: 15px;
  font-weight: 700;
  color: var(--bc-ink-3);
}

.title {
  margin: 10px 0 6px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--bc-ink);
  line-height: 1.4;
}

.sub {
  color: var(--bc-ink-3);
  font-size: 12px;
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-variant-numeric: tabular-nums;
}

.section {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--bc-border);
}

.sec-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--bc-ink-3);
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.desc {
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 16px;
  padding: 14px 16px;
  color: var(--bc-ink);
  font-size: 13.5px;
}

.empty-text {
  color: var(--bc-ink-3);
  font-size: 13px;
}

.field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 24px;
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 16px;
  padding: 14px 16px;
}

.field {
  display: flex;
  font-size: 13px;
}

.field .k {
  width: 76px;
  color: var(--bc-ink-3);
  flex-shrink: 0;
}

.field .v {
  color: var(--bc-ink);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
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
  width: 128px;
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 14px;
  padding: 6px;
  box-shadow: var(--bc-shadow-card);
}

.g-thumb {
  width: 114px;
  height: 114px;
  border-radius: 10px;
  cursor: zoom-in;
  display: block;
}

.g-meta {
  font-size: 11.5px;
  color: var(--bc-ink-2);
  margin-top: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.g-ops {
  display: flex;
  gap: 2px;
  margin-top: 2px;
}

.attach-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 14px;
}

.thumb {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  flex-shrink: 0;
  cursor: zoom-in;
}

.file-icon {
  width: 42px;
  height: 42px;
  border-radius: 11px;
  background: var(--bc-subtle);
  color: var(--bc-ink-2);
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
  font-weight: 500;
  color: var(--bc-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ameta {
  font-size: 11.5px;
  color: var(--bc-ink-3);
  margin-top: 2px;
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 14px;
}

.comment {
  display: flex;
  gap: 10px;
}

.cavatar {
  background: #e8dfd1;
  color: #544736;
  font-weight: 700;
  flex-shrink: 0;
  font-size: 12px;
}

.cbody {
  flex: 1;
  min-width: 0;
}

.chead {
  display: flex;
  gap: 10px;
  align-items: baseline;
}

.cname {
  font-size: 13px;
  font-weight: 600;
  color: var(--bc-ink);
}

.ctime {
  font-size: 11.5px;
  color: var(--bc-ink-3);
  font-variant-numeric: tabular-nums;
}

.ccontent {
  margin-top: 5px;
  font-size: 13px;
  color: var(--bc-ink);
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 14px;
  padding: 10px 14px;
}

.comment-input {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}

.log-timeline {
  padding: 12px 16px 4px;
  background: var(--bc-surface);
  border: 1px solid var(--bc-border);
  border-radius: 16px;
}

.log-user {
  font-weight: 600;
  color: var(--bc-ink);
  margin-right: 6px;
}

.log-action {
  color: var(--bc-accent-text);
  font-weight: 500;
  margin-right: 6px;
}

.log-detail {
  color: var(--bc-ink-2);
  font-size: 13px;
}

/* 编辑弹窗：附件区 */
.attach-area .tip {
  color: var(--bc-ink-3);
  font-size: 12px;
  margin-top: 6px;
}
.file-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  width: 100%;
}
.file-list li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--bc-subtle);
  margin-bottom: 5px;
  font-size: 13px;
}
.fname {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fsize {
  color: var(--bc-ink-3);
  font-size: 12px;
}
.rm {
  cursor: pointer;
  color: var(--bc-ink-3);
}
.rm:hover {
  color: var(--bc-terra);
}

/* 编辑弹窗：图片上传框 */
.img-drop-zone {
  width: 100%;
  border: 1px dashed var(--bc-border-strong);
  border-radius: 14px;
  padding: 12px;
  background: var(--bc-surface-warm);
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
  cursor: text;
}
.img-drop-zone:focus {
  outline: none;
  border-color: var(--bc-ink);
  box-shadow: 0 0 0 2px rgba(31, 30, 28, 0.1);
}
.img-drop-zone.drag-over {
  border-color: var(--bc-ink);
  background: var(--bc-subtle);
}
.drop-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--bc-ink-2);
  font-size: 13px;
  padding: 14px 0;
}
.drop-placeholder .tip,
.img-drop-zone .tip {
  color: var(--bc-ink-3);
  font-size: 12px;
}
.img-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 8px;
}
.img-item {
  position: relative;
  width: 92px;
  height: 92px;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--bc-border);
  cursor: grab;
  flex-shrink: 0;
}
.img-item.img-dragging {
  opacity: 0.4;
}
.img-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.img-rm {
  position: absolute;
  top: 4px;
  right: 4px;
  color: #fff;
  background: rgba(31, 30, 28, 0.58);
  border-radius: 50%;
  cursor: pointer;
  font-size: 16px;
}
.img-rm:hover {
  background: var(--bc-terra);
}
.img-order {
  position: absolute;
  left: 0;
  bottom: 0;
  background: rgba(31, 30, 28, 0.82);
  color: #faf8f4;
  font-size: 11px;
  line-height: 1;
  padding: 3px 7px;
  border-top-right-radius: 8px;
}
.img-add {
  width: 92px;
  height: 92px;
  flex-shrink: 0;
}
.img-add-inner {
  width: 92px;
  height: 92px;
  border: 1px dashed var(--bc-border-strong);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--bc-ink-3);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease;
}
.img-add-inner:hover {
  border-color: var(--bc-ink);
  color: var(--bc-ink);
}
</style>
