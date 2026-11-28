const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { getMaxAttachmentSizeMb } = require('./models');

const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// 禁止上传的扩展名（不区分大小写）
const BLOCKED_EXTS = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.dll', '.com', '.scr', '.ps1', '.vbs', '.js'];

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, crypto.randomUUID() + ext);
  },
});

// multer 1.x 把 originalname 按 latin1 解码，中文名需要转回 utf8
function decodeOriginalName(name) {
  try {
    return Buffer.from(name, 'latin1').toString('utf8');
  } catch (e) {
    return name;
  }
}

// 项目封面上传：单文件 coverFile，图片，≤2MB
function coverUpload(req, res, next) {
  const upload = multer({
    storage,
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) return cb(new Error('COVER_NOT_IMAGE'));
      cb(null, true);
    },
  }).single('coverFile');
  upload(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: '封面图片大小不能超过 2MB' });
    }
    if (err && err.message === 'COVER_NOT_IMAGE') {
      return res.status(400).json({ message: '封面必须是图片文件' });
    }
    if (err) return res.status(400).json({ message: '封面上传失败' });
    next();
  });
}

// 附件上传：字段名 files，多文件；大小上限动态读 settings 表（每次请求查库，改配置立即生效）
async function attachmentUpload(req, res, next) {
  let mb;
  try {
    mb = await getMaxAttachmentSizeMb();
  } catch (err) {
    return next(err);
  }
  const upload = multer({
    storage,
    limits: { fileSize: mb * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (BLOCKED_EXTS.includes(ext)) return cb(new Error('BLOCKED_EXT:' + ext));
      cb(null, true);
    },
  }).array('files', 20);
  upload(req, res, (err) => {
    // 出错时清理已落盘的文件
    if (err && req.files) req.files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: `附件大小超过限制（当前上限 ${mb} MB）` });
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ message: '单次最多上传 20 个文件' });
    }
    if (err && String(err.message).startsWith('BLOCKED_EXT:')) {
      return res.status(400).json({ message: `禁止上传 ${err.message.slice(12)} 类型的文件` });
    }
    if (err) return res.status(400).json({ message: '文件上传失败' });
    next();
  });
}

module.exports = { uploadsDir, coverUpload, attachmentUpload, decodeOriginalName, BLOCKED_EXTS };
