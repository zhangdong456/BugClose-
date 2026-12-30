<template>
  <div class="bc-card members-panel">
    <div class="head">
      <div class="sec-title">项目成员（{{ members.length }}）</div>
      <div class="add-row">
        <el-select
          v-model="selectedUserId"
          placeholder="选择要添加的员工"
          filterable
          style="width: 240px"
        >
          <el-option
            v-for="u in candidates"
            :key="u.id"
            :label="`${u.displayName}（${u.username}）`"
            :value="u.id"
          />
        </el-select>
        <el-button type="primary" :disabled="!selectedUserId" :loading="adding" @click="addMember">
          添加成员
        </el-button>
      </div>
    </div>

    <el-table :data="members" stripe>
      <el-table-column label="显示名" min-width="140">
        <template #default="{ row }">
          <div class="uname-cell">
            <el-avatar :size="28" class="mavatar">{{ (row.displayName || '?').charAt(0) }}</el-avatar>
            {{ row.displayName }}
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="username" label="用户名" min-width="120" />
      <el-table-column label="角色" width="90">
        <template #default="{ row }">
          <el-tag :type="row.role === 'admin' ? 'danger' : 'primary'" size="small" effect="plain">
            {{ row.role === 'admin' ? '管理员' : '员工' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="110" align="center">
        <template #default="{ row }">
          <el-popconfirm title="确定把该成员移出项目？" @confirm="removeMember(row)">
            <template #reference>
              <el-button size="small" type="danger" plain>移除</el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { adminListUsers, addProjectMember, removeProjectMember } from '../../api'

const props = defineProps({
  projectId: { type: [Number, String], required: true },
  members: { type: Array, default: () => [] }
})
const emit = defineEmits(['changed'])

const allUsers = ref([])
const selectedUserId = ref(null)
const adding = ref(false)

const candidates = computed(() =>
  allUsers.value.filter(
    (u) => u.status === '启用' && !props.members.some((m) => m.id === u.id)
  )
)

async function loadUsers() {
  try {
    const data = await adminListUsers()
    allUsers.value = data.list || []
  } catch {
    /* 拦截器已提示 */
  }
}

async function addMember() {
  adding.value = true
  try {
    await addProjectMember(props.projectId, selectedUserId.value)
    ElMessage.success('成员已添加')
    selectedUserId.value = null
    emit('changed')
  } finally {
    adding.value = false
  }
}

async function removeMember(row) {
  try {
    await removeProjectMember(props.projectId, row.id)
    ElMessage.success('成员已移除')
    emit('changed')
  } catch {
    /* 拦截器已提示 */
  }
}

onMounted(loadUsers)
</script>

<style scoped>
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}

.sec-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--bc-ink);
}

.add-row {
  display: flex;
  gap: 10px;
}

.uname-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  font-weight: 500;
  color: var(--bc-ink);
}

.mavatar {
  background: #e8dfd1;
  color: #544736;
  font-size: 12px;
  font-weight: 700;
}
</style>
