<template>
  <el-dialog
    :model-value="modelValue"
    :title="project ? '编辑项目' : '添加项目'"
    width="480px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @open="reset"
    @closed="revokePickedPreview"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
      <el-form-item label="项目名称" prop="name">
        <el-input v-model="form.name" maxlength="50" show-word-limit placeholder="最多 50 个字符" />
      </el-form-item>
      <el-form-item label="项目描述" prop="description">
        <el-input
          v-model="form.description"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          placeholder="最多 500 个字符"
        />
      </el-form-item>
      <el-form-item label="封面图">
        <div class="cover-row">
          <div class="cover-preview" :style="previewStyle">
            <img v-if="previewUrl" :src="previewUrl" alt="cover" />
            <span v-else>{{ coverInitial(form.name) }}</span>
          </div>
          <div>
            <el-upload :auto-upload="false" :show-file-list="false" accept="image/*" :on-change="onPick">
              <el-button :icon="Upload">选择图片</el-button>
            </el-upload>
            <div class="tip">可选，图片 ≤ 2MB</div>
            <div v-if="form.coverFile" class="picked">{{ form.coverFile.name }}</div>
          </div>
        </div>
      </el-form-item>
      <el-form-item v-if="project" label="状态" prop="status">
        <el-radio-group v-model="form.status">
          <el-radio value="正常">正常</el-radio>
          <el-radio value="归档">归档</el-radio>
        </el-radio-group>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="loading" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onUnmounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Upload } from '@element-plus/icons-vue'
import { createProject, updateProject } from '../api'
import { coverColor, coverInitial } from '../utils/format'

const props = defineProps({
  modelValue: Boolean,
  project: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const formRef = ref()
const loading = ref(false)
const form = reactive({ name: '', description: '', coverFile: null, status: '正常' })
const pickedPreview = ref('')

const rules = {
  name: [{ required: true, message: '请输入项目名称', trigger: 'blur' }]
}

const previewUrl = computed(() => pickedPreview.value || props.project?.cover || '')
const previewStyle = computed(() =>
  previewUrl.value ? {} : { background: coverColor(form.name || props.project?.name) }
)

function revokePickedPreview() {
  if (pickedPreview.value) {
    URL.revokeObjectURL(pickedPreview.value)
    pickedPreview.value = ''
  }
}

function reset() {
  form.name = props.project?.name || ''
  form.description = props.project?.description || ''
  form.coverFile = null
  form.status = props.project?.status || '正常'
  revokePickedPreview()
  formRef.value?.clearValidate()
}

function onPick(file) {
  const raw = file.raw
  if (!raw) return
  if (!raw.type.startsWith('image/')) {
    ElMessage.error('封面只能是图片文件')
    return
  }
  if (raw.size > 2 * 1024 * 1024) {
    ElMessage.error('封面图片不能超过 2MB')
    return
  }
  form.coverFile = raw
  revokePickedPreview()
  pickedPreview.value = URL.createObjectURL(raw)
}

onUnmounted(revokePickedPreview)

async function submit() {
  await formRef.value.validate()
  loading.value = true
  try {
    const payload = {
      name: form.name,
      description: form.description,
      coverFile: form.coverFile || undefined
    }
    if (props.project) {
      await updateProject(props.project.id, { ...payload, status: form.status })
      ElMessage.success('项目已更新')
    } else {
      await createProject(payload)
      ElMessage.success('项目创建成功')
    }
    emit('update:modelValue', false)
    emit('saved')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.cover-row {
  display: flex;
  gap: 14px;
  align-items: center;
}
.cover-preview {
  width: 72px;
  height: 72px;
  border-radius: 18px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 30px;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(48, 38, 24, 0.1), inset 0 0 0 1px rgba(0, 0, 0, 0.05);
}
.cover-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.tip {
  color: var(--bc-ink-3);
  font-size: 12px;
  margin-top: 6px;
}
.picked {
  color: var(--bc-accent-text);
  font-size: 12px;
  margin-top: 2px;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
