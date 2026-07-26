import { reactive } from 'vue'
import http from '../api/http'

// 运行时外部配置（server/.env 的 APP_NAME / SHOW_PLAN_DUE_DATES，重启服务后生效）
// 免登录接口，登录页也能用；默认 BugClose + 显示日期，接口失败不影响使用
export const appConfig = reactive({
  appName: 'BugClose',
  showPlanDueDates: true,
  showUpdatedTime: true,
  loaded: false
})

let loadingPromise = null

export function loadAppConfig(force = false) {
  if (appConfig.loaded && !force) return Promise.resolve(appConfig)
  if (loadingPromise && !force) return loadingPromise
  loadingPromise = http
    .get('/public/config')
    .then((data) => {
      appConfig.appName = (data.appName || 'BugClose').trim() || 'BugClose'
      appConfig.showPlanDueDates = data.showPlanDueDates !== false
      appConfig.showUpdatedTime = data.showUpdatedTime !== false
    })
    .catch(() => {
      /* 保持默认 */
    })
    .finally(() => {
      appConfig.loaded = true
      document.title = `${appConfig.appName} · 缺陷管理平台`
      loadingPromise = null
    })
  return loadingPromise
}
