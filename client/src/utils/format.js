// 枚举与展示工具
export const STATUS_TYPES = ['未解决', '待审核', '已解决', '已关闭']
// 严重程度底层枚举沿用数据库原值（普通/紧急/严重）保证存量数据零风险，展示文本映射为「低/中/高」，默认「中」（紧急）
export const SEVERITY_TYPES = ['普通', '紧急', '严重']
export const SEVERITY_DEFAULT = '紧急'
export const SEVERITY_LABELS = { 普通: '低', 紧急: '中', 严重: '高' }
export const severityLabel = (s) => SEVERITY_LABELS[s] || s || ''
export const WORK_STATUS_TYPES = ['未开始', '进行中']
export const ISSUE_TYPES = ['缺陷', '任务', '提案']

export const statusTagType = (s) =>
  ({ 未解决: 'danger', 待审核: 'warning', 已解决: 'success', 已关闭: 'info' }[s] || 'info')

export const severityTagType = (s) =>
  ({ 普通: 'primary', 紧急: 'warning', 严重: 'danger' }[s] || 'info')

export const workStatusTagType = (s) =>
  ({ 未开始: 'info', 进行中: 'success' }[s] || 'info')

export const typeTagType = (t) =>
  ({ 缺陷: 'danger', 任务: 'primary', 提案: 'success' }[t] || 'info')

// 危险扩展名（与后端一致）
export const FORBIDDEN_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.sh', '.msi', '.dll', '.com', '.scr', '.ps1', '.vbs', '.js'
]

export const isForbiddenFile = (filename) => {
  const lower = (filename || '').toLowerCase()
  return FORBIDDEN_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

export const isImageMime = (mime, filename) => {
  if (mime && mime.startsWith('image/')) return true
  const lower = (filename || '').toLowerCase()
  return ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].some((e) => lower.endsWith(e))
}

export const formatDate = (v) => {
  if (!v) return ''
  // DATEONLY 是日历日期，按 UTC 时间戳转成本地时间会在部分时区退一天。
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const formatDateTime = (v) => {
  if (!v) return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${day} ${hh}:${mm}`
}

export const formatSize = (bytes) => {
  if (bytes === null || bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// 项目首字母色块（暖雾白瓷低饱和柔光渐变）
const COVER_COLORS = [
  'linear-gradient(145deg, #d9b591, #b88c62)',
  'linear-gradient(145deg, #9bafd9, #6b82b8)',
  'linear-gradient(145deg, #8cbfa4, #5b9677)',
  'linear-gradient(145deg, #c7a6d4, #9673ad)',
  'linear-gradient(145deg, #df9d93, #be7167)',
  'linear-gradient(145deg, #a3b8b2, #738f87)'
]
export const coverColor = (name) => {
  let hash = 0
  for (const ch of String(name || '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return COVER_COLORS[hash % COVER_COLORS.length]
}
export const coverInitial = (name) => (name || '?').trim().charAt(0).toUpperCase()
