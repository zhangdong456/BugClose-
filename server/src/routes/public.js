const config = require('../config');
const { createRouter } = require('../middleware/asyncHandler');

const router = createRouter();

// GET /api/public/config（免登录）：前端运行时读取的外部配置
// appName / showPlanDueDates / showUpdatedTime 均来自 server/.env，改后重启服务生效
router.get('/config', async (req, res) => {
  res.json({
    appName: config.appName,
    showPlanDueDates: config.showPlanDueDates,
    showUpdatedTime: config.showUpdatedTime,
  });
});

module.exports = router;
