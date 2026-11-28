const { auth, adminOnly } = require('../middleware/auth');
const { createRouter } = require('../middleware/asyncHandler');
const { getMaxAttachmentSizeMb, setSetting } = require('../models');
const { writeLog } = require('../middleware/log');

const router = createRouter();
router.use(auth);

// GET /api/settings（任何登录用户）
router.get('/', async (req, res) => {
  res.json({ maxAttachmentSizeMb: await getMaxAttachmentSizeMb() });
});

// PUT /api/settings（admin）
router.put('/', adminOnly, async (req, res) => {
  const mb = parseInt(req.body && req.body.maxAttachmentSizeMb, 10);
  if (!Number.isInteger(mb) || mb < 1 || mb > 1024) {
    return res.status(400).json({ message: '附件大小上限须为 1-1024 的整数（MB）' });
  }
  await setSetting('max_attachment_size_mb', mb);
  await writeLog(null, req.user.id, '修改配置', `附件大小上限改为 ${mb} MB`);
  res.json({ maxAttachmentSizeMb: mb });
});

module.exports = router;
