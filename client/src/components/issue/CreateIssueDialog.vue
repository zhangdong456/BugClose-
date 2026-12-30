<template>
  <el-dialog
    :model-value="modelValue"
    title="新建问题"
    width="640px"
    :close-on-click-modal="false"
    class="create-issue-dialog"
    @update:model-value="onClose"
    @open="reset"
    @closed="revokeImages"
  >
    <template #header>
      <div class="dlg-title">
        <el-icon color="#0096e0" :size="18"><CirclePlus /></el-icon>
        <span>新建问题</span>
      </div>
    </template>

    <el-tabs v-model="activeTab" class="issue-tabs">
      <el-tab-pane label="信息与描述" name="info">
        <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
          <el-form-item label="问题类型" prop="type">
            <el-select v-model="form.type" style="width: 200px">
              <el-option v-for="t in ISSUE_TYPES" :key="t" :label="t" :value="t" />
            </el-select>
          </el-form-item>
          <el-form-item label="标题" prop="title">
            <el-input v-model="form.title" maxlength="200" show-word-limit placeholder="最多输入 200 个字符" />
          </el-form-item>
          <el-form-item label="严重程度" prop="severity">
            <el-radio-group v-model="form.severity">
              <el-radio-button v-for="s in SEVERITY_TYPES" :key="s" :value="s">{{ severityLabel(s) }}</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="描述" prop="description">
            <el-input
              v-model="form.description"
              type="textarea"
              :rows="6"
              maxlength="2000"
              show-word-limit
              placeholder="最多输入 2000 个字符"
            />
          </el-form-item>
          <el-form-item label="附件">
            <div class="attach-area">
              <el-upload
                :auto-upload="false"
                :show-file-list="false"
                multiple
                :on-change="onPick"
              >
                <el-button :icon="Paperclip" plain>添加附件</el-button>
              </el-upload>
              <div class="tip">
                单个文件 ≤ {{ maxSizeMb }}MB；禁止 exe/bat/cmd/sh 等可执行类型
              </div>
              <ul v-if="files.length" class="file-list">
                <li v-for="(f, i) in files" :key="i">
                  <el-icon><Document /></el-icon>
                  <span class="fname" :title="f.name">{{ f.name }}</span>
                  <span class="fsize">{{ formatSize(f.size) }}</span>
                  <el-icon class="rm" @click="files.splice(i, 1)"><Close /></el-icon>
                </li>
              </ul>
            </div>
          </el-form-item>
          <el-form-item label="图片">
            <div
              class="img-drop-zone"
              :class="{ 'drag-over': dragOver }"
              tabindex="0"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDropImages"
              @paste="onPasteImages"
            >
              <div v-if="!images.length" class="drop-placeholder">
                <el-icon :size="26"><Picture /></el-icon>
                <div>将本地图片拖拽到这里，或</div>
                <el-upload :auto-upload="false" :show-file-list="false" multiple accept="image/*" :on-change="onPickImage">
                  <el-button :icon="Plus" plain size="small">上传图片</el-button>
                </el-upload>
                <div class="tip">支持多张图片；单个 ≤ {{ maxSizeMb }}MB；点击此框后可直接 Ctrl+V 粘贴截图</div>
              </div>
              <template v-else>
                <div class="img-grid">
                  <div
                    v-for="(img, i) in images"
                    :key="img.key"
                    class="img-item"
                    :class="{ 'img-dragging': dragIndex === i }"
                    draggable="true"
                    :title="img.name + '（拖拽可排序，双击放大）'"
                    @dragstart="dragIndex = i"
                    @dragend="dragIndex = -1"
                    @dragover.prevent
                    @drop.prevent="onSort(i)"
                    @dblclick="openImgViewer(i)"
                  >
                    <img :src="img.url" :alt="img.name" />
                    <el-icon class="img-rm" @click.stop="removeImage(i)"><CircleCloseFilled /></el-icon>
                    <div class="img-order">{{ i + 1 }}</div>
                  </div>
                  <el-upload :auto-upload="false" :show-file-list="false" multiple accept="image/*" :on-change="onPickImage" class="img-add">
                    <div class="img-add-inner">
                      <el-icon :size="20"><Plus /></el-icon>
                      <span>继续添加</span>
                    </div>
                  </el-upload>
                </div>
                <div class="tip">拖拽图片可调整顺序，双击可放大查看；提交后按当前顺序上传；点击框内空白处可 Ctrl+V 继续粘贴</div>
              </template>
            </div>
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <el-tab-pane label="人员与计划" name="plan">
        <el-form ref="planFormRef" :model="form" :rules="rules" label-width="90px">
          <el-form-item label="处理人" prop="assigneeId">
            <el-select v-model="form.assigneeId" placeholder="选择项目成员（必选）" style="width: 280px">
              <el-option v-for="m in members" :key="m.id" :label="m.displayName" :value="m.id" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="appConfig.showPlanDueDates" label="计划日期">
            <el-date-picker
              v-model="form.planDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 280px"
            />
          </el-form-item>
          <el-form-item v-if="appConfig.showPlanDueDates" label="截止日期">
            <el-date-picker
              v-model="form.dueDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 280px"
            />
          </el-form-item>
        </el-form>
      </el-tab-pane>
    </el-tabs>

    <template #footer>
      <el-button @click="onClose(false)">取消</el-button>
      <el-button type="primary" :loading="loading" @click="submit">提交</el-button>
    </template>

    <teleport to="body">
      <el-image-viewer
        v-if="imgViewerVisible"
        :url-list="images.map((img) => img.url)"
        :initial-index="imgViewerIndex"
        @close="imgViewerVisible = false"
      />
    </teleport>
  </el-dialog>
</template>

<script setup>
import { inject, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Paperclip, CirclePlus, Picture, Plus, CircleCloseFilled } from '@element-plus/icons-vue'
import { createIssue, uploadAttachments, getSettings } from '../../api'
import { appConfig } from '../../utils/appConfig'
import {
  ISSUE_TYPES, SEVERITY_TYPES, SEVERITY_DEFAULT, severityLabel,
  isForbiddenFile, isImageMime, formatSize
} from '../../utils/format'

const props = defineProps({
  modelValue: Boolean,
  projectId: { type: [Number, String], required: true },
  members: { type: Array, default: () => [] },
  maxSizeMb: { type: Number, default: null }
})
const emit = defineEmits(['update:modelValue', 'created'])

// 项目详情页提供的角标刷新
const reloadProject = inject('reloadProject', () => {})

const formRef = ref()
const planFormRef = ref()
const activeTab = ref('info')
const loading = ref(false)
const files = ref([])
const maxSizeMb = ref(props.maxSizeMb || 10)

watch(() => props.maxSizeMb, (v) => {
  if (v) maxSizeMb.value = v
})

// 图片放大查看器（双击图片框中的图片，原图查看 + 翻页）
const imgViewerVisible = ref(false)
const imgViewerIndex = ref(0)

// 图片上传框：多张 + 拖拽 + 自由排序
const images = ref([]) // { key, raw, name, url }
const dragOver = ref(false)
const dragIndex = ref(-1)
let imgKey = 0

const form = reactive({
  title: '',
  type: '缺陷',
  severity: SEVERITY_DEFAULT,
  description: '',
  assigneeId: null,
  planDate: null,
  dueDate: null
})

const rules = {
  title: [{ required: true, message: '请输入标题', trigger: 'blur' }],
  type: [{ required: true, message: '请选择问题类型', trigger: 'change' }],
  severity: [{ required: true, message: '请选择严重程度', trigger: 'change' }],
  assigneeId: [{ required: true, message: '必须指定处理人', trigger: 'change' }]
}

function revokeImages() {
  images.value.forEach((img) => URL.revokeObjectURL(img.url))
  images.value = []
}

function openImgViewer(i) {
  imgViewerIndex.value = i
  imgViewerVisible.value = true
}

function reset() {
  activeTab.value = 'info'
  form.title = ''
  form.type = '缺陷'
  form.severity = SEVERITY_DEFAULT
  form.description = ''
  form.assigneeId = null
  form.planDate = null
  form.dueDate = null
  files.value = []
  revokeImages()
  dragOver.value = false
  dragIndex.value = -1
  imgViewerVisible.value = false
  formRef.value?.clearValidate()
  planFormRef.value?.clearValidate()
}

function onPick(file) {
  const raw = file.raw
  if (!raw) return
  if (isForbiddenFile(raw.name)) {
    ElMessage.error(`「${raw.name}」为禁止上传的文件类型`)
    return
  }
  if (raw.size > maxSizeMb.value * 1024 * 1024) {
    ElMessage.error(`「${raw.name}」超过 ${maxSizeMb.value}MB 大小限制`)
    return
  }
  files.value.push(raw)
}

// ---------- 图片框 ----------

function addImages(rawFiles) {
  for (const raw of rawFiles) {
    if (!raw) continue
    if (!(raw.type && raw.type.startsWith('image/')) && !isImageMime(null, raw.name)) {
      ElMessage.error(`「${raw.name}」不是图片文件`)
      continue
    }
    if (raw.size > maxSizeMb.value * 1024 * 1024) {
      ElMessage.error(`「${raw.name}」超过 ${maxSizeMb.value}MB 大小限制`)
      continue
    }
    images.value.push({ key: ++imgKey, raw, name: raw.name, url: URL.createObjectURL(raw) })
  }
}

function onPickImage(file) {
  addImages([file.raw])
}

function onDropImages(e) {
  dragOver.value = false
  // 拖拽排序中的内部拖动不经过这里（item 上有 @drop.prevent 拦截）
  addImages(Array.from(e.dataTransfer?.files || []))
}

// 剪贴板粘贴：点击过图片框（获得焦点）后 Ctrl+V 即可把截图/复制的图片加入列表
function onPasteImages(e) {
  const items = Array.from(e.clipboardData?.items || [])
  const pasted = items
    .filter((it) => it.kind === 'file' && it.type && it.type.startsWith('image/'))
    .map((it) => it.getAsFile())
    .filter(Boolean)
  if (!pasted.length) return
  e.preventDefault()
  addImages(pasted)
}

function onSort(targetIndex) {
  const from = dragIndex.value
  dragIndex.value = -1
  if (from < 0 || from === targetIndex) return
  const [moved] = images.value.splice(from, 1)
  images.value.splice(targetIndex, 0, moved)
}

function removeImage(i) {
  URL.revokeObjectURL(images.value[i].url)
  images.value.splice(i, 1)
}

function onClose(v) {
  emit('update:modelValue', v)
}

async function submit() {
  try {
    await formRef.value.validate()
  } catch {
    activeTab.value = 'info'
    return
  }
  try {
    await planFormRef.value.validate()
  } catch {
    // 未指定处理人：切到「人员与计划」页签并显示红色校验提示
    activeTab.value = 'plan'
    return
  }
  loading.value = true
  try {
    const { issue } = await createIssue(props.projectId, {
      title: form.title,
      type: form.type,
      severity: form.severity,
      description: form.description || undefined,
      assigneeId: form.assigneeId || undefined,
      // 日期功能被外部配置关闭时不提交这两个字段
      planDate: appConfig.showPlanDueDates ? form.planDate || undefined : undefined,
      dueDate: appConfig.showPlanDueDates ? form.dueDate || undefined : undefined
    })
    if (files.value.length) {
      try {
        await uploadAttachments(issue.id, files.value)
      } catch {
        ElMessage.warning('问题已创建，但部分附件上传失败，可在详情中重新上传')
      }
    }
    // 图片按用户拖拽排序后的顺序上传（后端按文件顺序入库，详情按入库顺序展示）
    if (images.value.length) {
      try {
        await uploadAttachments(issue.id, images.value.map((img) => img.raw))
      } catch {
        ElMessage.warning('问题已创建，但部分图片上传失败，可在详情中重新上传')
      }
    }
    ElMessage.success('问题提交成功')
    emit('update:modelValue', false)
    emit('created', issue)
    reloadProject()
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  if (props.maxSizeMb) return
  try {
    const s = await getSettings()
    maxSizeMb.value = s.maxAttachmentSizeMb || 10
  } catch {
    /* 忽略，用默认值 */
  }
})

onUnmounted(revokeImages)
</script>

<style scoped>
.dlg-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  color: var(--bc-ink);
}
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

/* 图片上传框 */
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
