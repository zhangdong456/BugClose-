<template>
  <div class="page-wrap">
    <AppHeader :crumbs="[{ label: '我的项目', to: '/' }, { label: '后台管理' }]" />

    <div class="bc-page">
      <div class="bc-card admin-card">
        <el-tabs v-model="tab">
          <!-- 员工管理 -->
          <el-tab-pane label="员工管理" name="users">
            <div class="pane-toolbar">
              <el-button type="primary" :icon="Plus" @click="openCreateUser">新建员工</el-button>
            </div>
            <el-table :data="users" stripe v-loading="usersLoading">
              <el-table-column prop="id" label="ID" width="70" />
              <el-table-column prop="username" label="用户名" min-width="120" />
              <el-table-column prop="displayName" label="显示名" min-width="120" />
              <el-table-column label="角色" width="100">
                <template #default="{ row }">
                  <el-tag :type="row.role === 'admin' ? 'danger' : 'primary'" size="small" effect="plain">
                    {{ row.role === 'admin' ? '管理员' : '员工' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="90">
                <template #default="{ row }">
                  <el-tag :type="row.status === '启用' ? 'success' : 'info'" size="small" effect="dark" round>
                    {{ row.status }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="340" align="center">
                <template #default="{ row }">
                  <el-button size="small" text type="primary" @click="openEditUser(row)">编辑</el-button>
                  <el-button size="small" text type="warning" @click="openResetPwd(row)">重置密码</el-button>
                  <el-button
                    v-if="row.id !== auth.user?.id"
                    size="small"
                    text
                    :type="row.status === '启用' ? 'danger' : 'success'"
                    @click="toggleStatus(row)"
                  >
                    {{ row.status === '启用' ? '禁用' : '启用' }}
                  </el-button>
                  <el-button
                    v-if="row.id !== auth.user?.id && row.role !== 'admin'"
                    size="small"
                    text
                    type="danger"
                    @click="removeUser(row)"
                  >
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <!-- 项目管理 -->
          <el-tab-pane label="项目管理" name="projects">
            <el-table :data="projects" stripe v-loading="projectsLoading">
              <el-table-column prop="id" label="ID" width="70" />
              <el-table-column label="项目" min-width="200">
                <template #default="{ row }">
                  <div class="p-cell">
                    <div class="mini-cover">
                      <img v-if="row.cover" :src="row.cover" alt="" />
                      <span v-else :style="{ background: coverColor(row.name) }">{{ coverInitial(row.name) }}</span>
                    </div>
                    <div>
                      <div class="pname">{{ row.name }}</div>
                      <div class="pdesc">{{ row.description || '暂无描述' }}</div>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="memberCount" label="成员数" width="90" align="center" />
              <el-table-column prop="issueCount" label="问题数" width="90" align="center" />
              <el-table-column label="状态" width="90">
                <template #default="{ row }">
                  <el-tag :type="row.status === '正常' ? 'success' : 'info'" size="small" effect="dark" round>
                    {{ row.status }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="创建时间" width="120">
                <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="240" align="center">
                <template #default="{ row }">
                  <el-button size="small" text type="primary" @click="openEditProject(row)">编辑</el-button>
                  <el-button
                    size="small"
                    text
                    :type="row.status === '正常' ? 'warning' : 'success'"
                    @click="toggleArchive(row)"
                  >
                    {{ row.status === '正常' ? '归档' : '恢复' }}
                  </el-button>
                  <el-button size="small" text type="danger" @click="removeProject(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <!-- 系统配置 -->
          <el-tab-pane label="系统配置" name="settings">
            <div class="settings-form" v-loading="settingsLoading">
              <el-form label-width="180px" style="max-width: 520px">
                <el-form-item label="附件大小上限（MB）">
                  <el-input-number v-model="settings.maxAttachmentSizeMb" :min="1" :max="1024" :step="1" />
                </el-form-item>
                <el-form-item>
                  <el-button type="primary" :loading="saving" @click="saveSettings">保存</el-button>
                  <span class="set-tip">保存后立即生效，前端上传校验与后端限制同步更新</span>
                </el-form-item>
              </el-form>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>

    <!-- 新建 / 编辑员工 -->
    <el-dialog
      v-model="userDialogVisible"
      :title="editingUser ? '编辑员工' : '新建员工'"
      width="440px"
      :close-on-click-modal="false"
      @open="resetUserForm"
    >
      <el-form ref="userFormRef" :model="userForm" :rules="userRules" label-width="90px">
        <el-form-item v-if="!editingUser" label="用户名" prop="username">
          <el-input v-model="userForm.username" placeholder="4-32 位字母数字下划线" />
        </el-form-item>
        <el-form-item label="显示名" prop="displayName">
          <el-input v-model="userForm.displayName" placeholder="员工姓名" />
        </el-form-item>
        <el-form-item v-if="!editingUser" label="初始密码" prop="password">
          <el-input v-model="userForm.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-radio-group v-model="userForm.role">
            <el-radio value="staff">员工</el-radio>
            <el-radio value="admin">管理员</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="editingUser" label="状态" prop="status">
          <el-radio-group v-model="userForm.status">
            <el-radio value="启用">启用</el-radio>
            <el-radio value="禁用" :disabled="editingUser?.id === auth.user?.id">禁用</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="userDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="userSaving" @click="saveUser">保存</el-button>
      </template>
    </el-dialog>

    <!-- 重置密码 -->
    <el-dialog v-model="resetVisible" title="重置密码" width="400px" :close-on-click-modal="false">
      <div class="reset-tip">
        为用户 <b>{{ resetTarget?.displayName }}</b> 设置新密码，重置后该用户首次登录需修改密码
      </div>
      <el-form label-width="80px" style="margin-top: 14px">
        <el-form-item label="新密码">
          <el-input v-model="resetPwd" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resetVisible = false">取消</el-button>
        <el-button type="primary" :disabled="resetPwd.length < 6" :loading="resetting" @click="doResetPwd">
          确定
        </el-button>
      </template>
    </el-dialog>

    <CreateProjectDialog
      v-model="projectDialogVisible"
      :project="editingProject"
      @saved="loadProjects"
    />
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import AppHeader from '../components/AppHeader.vue'
import CreateProjectDialog from '../components/CreateProjectDialog.vue'
import {
  adminListUsers, adminCreateUser, adminUpdateUser, adminResetPassword, adminDeleteUser,
  listProjects, updateProject, deleteProject, getSettings, updateSettings
} from '../api'
import { useAuthStore } from '../stores/auth'
import { formatDate, coverColor, coverInitial } from '../utils/format'

const auth = useAuthStore()
const tab = ref('users')

// ---------- 员工管理 ----------
const users = ref([])
const usersLoading = ref(false)
const userDialogVisible = ref(false)
const userSaving = ref(false)
const editingUser = ref(null)
const userFormRef = ref()
const userForm = reactive({ username: '', displayName: '', password: '', role: 'staff', status: '启用' })

const userRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { pattern: /^\w{4,32}$/, message: '4-32 位字母、数字、下划线', trigger: 'blur' }
  ],
  displayName: [{ required: true, message: '请输入显示名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入初始密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 位', trigger: 'blur' }
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }]
}

async function loadUsers() {
  usersLoading.value = true
  try {
    const data = await adminListUsers()
    users.value = data.list || []
  } finally {
    usersLoading.value = false
  }
}

function openCreateUser() {
  editingUser.value = null
  userDialogVisible.value = true
}

function openEditUser(row) {
  editingUser.value = row
  userDialogVisible.value = true
}

function resetUserForm() {
  if (editingUser.value) {
    userForm.username = editingUser.value.username
    userForm.displayName = editingUser.value.displayName
    userForm.password = ''
    userForm.role = editingUser.value.role
    userForm.status = editingUser.value.status
  } else {
    userForm.username = ''
    userForm.displayName = ''
    userForm.password = ''
    userForm.role = 'staff'
    userForm.status = '启用'
  }
  userFormRef.value?.clearValidate()
}

async function saveUser() {
  await userFormRef.value.validate()
  userSaving.value = true
  try {
    if (editingUser.value) {
      await adminUpdateUser(editingUser.value.id, {
        displayName: userForm.displayName,
        role: userForm.role,
        status: userForm.status
      })
      ElMessage.success('员工信息已更新')
    } else {
      await adminCreateUser({
        username: userForm.username,
        displayName: userForm.displayName,
        password: userForm.password,
        role: userForm.role
      })
      ElMessage.success('员工创建成功')
    }
    userDialogVisible.value = false
    loadUsers()
  } finally {
    userSaving.value = false
  }
}

async function toggleStatus(row) {
  const target = row.status === '启用' ? '禁用' : '启用'
  try {
    await ElMessageBox.confirm(`确定${target}账号「${row.displayName}」？`, `${target}账号`, { type: 'warning' })
  } catch {
    return
  }
  try {
    await adminUpdateUser(row.id, { status: target })
    ElMessage.success(`已${target}`)
    loadUsers()
  } catch {
    /* 拦截器已提示 */
  }
}

// 彻底删除员工（有业务数据的账号后端会拒绝并建议禁用）
async function removeUser(row) {
  try {
    await ElMessageBox.confirm(
      `彻底删除员工账号「${row.displayName}（${row.username}）」？删除后无法登录、不可恢复！`,
      '彻底删除员工',
      { type: 'error', confirmButtonText: '彻底删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  try {
    await adminDeleteUser(row.id)
    ElMessage.success('员工账号已删除')
    loadUsers()
  } catch {
    /* 拦截器已提示（如：存在业务数据建议禁用） */
  }
}

const resetVisible = ref(false)
const resetTarget = ref(null)
const resetPwd = ref('')
const resetting = ref(false)

function openResetPwd(row) {
  resetTarget.value = row
  resetPwd.value = ''
  resetVisible.value = true
}

async function doResetPwd() {
  resetting.value = true
  try {
    await adminResetPassword(resetTarget.value.id, resetPwd.value)
    ElMessage.success('密码已重置')
    resetVisible.value = false
  } finally {
    resetting.value = false
  }
}

// ---------- 项目管理 ----------
const projects = ref([])
const projectsLoading = ref(false)
const projectDialogVisible = ref(false)
const editingProject = ref(null)

async function loadProjects() {
  projectsLoading.value = true
  try {
    const data = await listProjects()
    projects.value = data.list || []
  } finally {
    projectsLoading.value = false
  }
}

function openEditProject(row) {
  editingProject.value = row
  projectDialogVisible.value = true
}

async function toggleArchive(row) {
  const target = row.status === '正常' ? '归档' : '正常'
  try {
    await ElMessageBox.confirm(`确定${target === '归档' ? '归档' : '恢复'}项目「${row.name}」？`, '提示', { type: 'warning' })
  } catch {
    return
  }
  try {
    await updateProject(row.id, { name: row.name, status: target })
    ElMessage.success('操作成功')
    loadProjects()
  } catch {
    /* 拦截器已提示 */
  }
}

// 彻底删除项目（问题/评论/日志/附件/成员一并清除）
async function removeProject(row) {
  try {
    await ElMessageBox.confirm(
      `彻底删除项目「${row.name}」？项目内 ${row.issueCount ?? 0} 个问题及其评论、日志、附件将一并删除，不可恢复！`,
      '彻底删除项目',
      { type: 'error', confirmButtonText: '彻底删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  try {
    await deleteProject(row.id)
    ElMessage.success('项目已删除')
    loadProjects()
  } catch {
    /* 拦截器已提示 */
  }
}

// ---------- 系统配置 ----------
const settings = reactive({ maxAttachmentSizeMb: 10 })
const settingsLoading = ref(false)
const saving = ref(false)

async function loadSettings() {
  settingsLoading.value = true
  try {
    const data = await getSettings()
    settings.maxAttachmentSizeMb = data.maxAttachmentSizeMb || 10
  } finally {
    settingsLoading.value = false
  }
}

async function saveSettings() {
  saving.value = true
  try {
    await updateSettings(settings.maxAttachmentSizeMb)
    ElMessage.success('配置已保存并生效')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadUsers()
  loadProjects()
  loadSettings()
})
</script>

<style scoped>
.admin-card {
  padding: 12px 22px 22px;
}

.pane-toolbar {
  margin-bottom: 14px;
  display: flex;
  justify-content: flex-end;
}

.reset-tip {
  font-size: 13px;
  color: var(--bc-ink-2);
}

.p-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mini-cover {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(48, 38, 24, 0.08);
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
  font-size: 16px;
  font-weight: 700;
}

.pname {
  font-weight: 600;
  color: var(--bc-ink);
  font-size: 13.5px;
}

.pdesc {
  color: var(--bc-ink-3);
  font-size: 12px;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.set-tip {
  margin-left: 12px;
  color: var(--bc-ink-3);
  font-size: 12px;
}
</style>
