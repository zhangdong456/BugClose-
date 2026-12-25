import http from './http'

// 认证
export const login = (data) => http.post('/auth/login', data)
export const getMe = () => http.get('/auth/me')
export const changePassword = (data) => http.post('/auth/change-password', data)

// 管理员 - 员工管理
export const adminListUsers = () => http.get('/admin/users')
export const adminCreateUser = (data) => http.post('/admin/users', data)
export const adminUpdateUser = (id, data) => http.put(`/admin/users/${id}`, data)
export const adminResetPassword = (id, password) =>
  http.post(`/admin/users/${id}/reset-password`, { password })
export const adminDeleteUser = (id) => http.delete(`/admin/users/${id}`)

// 项目
export const listProjects = (keyword) =>
  http.get('/projects', { params: { keyword: keyword || undefined } })

export const createProject = ({ name, description, coverFile, status }) => {
  const fd = new FormData()
  fd.append('name', name)
  if (description) fd.append('description', description)
  if (coverFile) fd.append('coverFile', coverFile)
  if (status) fd.append('status', status)
  return http.post('/projects', fd, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

export const updateProject = (id, { name, description, coverFile, status }) => {
  const fd = new FormData()
  if (name !== undefined) fd.append('name', name)
  if (description !== undefined) fd.append('description', description)
  if (coverFile) fd.append('coverFile', coverFile)
  if (status !== undefined) fd.append('status', status)
  return http.put(`/projects/${id}`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

export const getProject = (id) => http.get(`/projects/${id}`)
export const getProjectOverview = (id) => http.get(`/projects/${id}/overview`)
export const addProjectMember = (id, userId) =>
  http.post(`/projects/${id}/members`, { userId })
export const removeProjectMember = (id, userId) =>
  http.delete(`/projects/${id}/members/${userId}`)
export const deleteProject = (id) => http.delete(`/projects/${id}`)

// 问题
export const listIssues = (projectId, params) =>
  http.get(`/projects/${projectId}/issues`, { params })
export const createIssue = (projectId, data) =>
  http.post(`/projects/${projectId}/issues`, data)
export const getIssue = (id) => http.get(`/issues/${id}`)
export const updateIssue = (id, data) => http.put(`/issues/${id}`, data)
export const addComment = (id, content) =>
  http.post(`/issues/${id}/comments`, { content })
export const startIssue = (id) => http.post(`/issues/${id}/start`)
export const pauseIssue = (id) => http.post(`/issues/${id}/pause`)
export const completeIssue = (id) => http.post(`/issues/${id}/complete`)
export const reviewIssue = (id, approved, comment) =>
  http.post(`/issues/${id}/review`, { approved, comment: comment || undefined })
export const assignIssue = (id, assigneeId, expectedStatus, expectedAssigneeId) =>
  http.post(`/issues/${id}/assign`, { assigneeId, expectedStatus, expectedAssigneeId })
export const closeIssue = (id) => http.post(`/issues/${id}/close`)
export const reopenIssue = (id) => http.post(`/issues/${id}/reopen`)
export const deleteIssue = (id) => http.delete(`/issues/${id}`)

// 附件（超过 20 个时按后端单次上限分批顺序上传，保持文件顺序）
export const uploadAttachments = async (issueId, files) => {
  const BATCH = 20
  if (files.length <= BATCH) {
    const fd = new FormData()
    files.forEach((f) => fd.append('files', f))
    return http.post(`/issues/${issueId}/attachments`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
  }
  const all = []
  for (let i = 0; i < files.length; i += BATCH) {
    const fd = new FormData()
    files.slice(i, i + BATCH).forEach((f) => fd.append('files', f))
    const res = await http.post(`/issues/${issueId}/attachments`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    if (res && Array.isArray(res.attachments)) all.push(...res.attachments)
  }
  return { attachments: all }
}
export const deleteAttachment = (id) => http.delete(`/attachments/${id}`)
export const updateAttachmentOrder = (issueId, ids) =>
  http.put(`/issues/${issueId}/attachments/order`, { ids })

// 系统配置
export const getSettings = () => http.get('/settings')
export const updateSettings = (maxAttachmentSizeMb) =>
  http.put('/settings', { maxAttachmentSizeMb })
