// 老图片自动压缩（2026-07-22）
// 规则：所属问题创建超过 2 个月的图片附件，压缩至约一半体积以节省磁盘空间。
// 执行：服务启动 30 秒后首跑，之后每 24 小时一次；全部异常捕获，不影响主服务。
// 幂等：压缩/跳过后置 attachments.compressed=1，不会重复压缩导致画质逐次劣化。
const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const Jimp = require('jimp');
const { Attachment, Issue } = require('./models');
const { uploadsDir } = require('./upload');

const MAX_AGE_MONTHS = 2; // 任务超过该月龄才压缩
const MIN_BYTES = 100 * 1024; // 小于 100KB 的图片不压（收益太小）
const MAX_WIDTH = 1600; // 超过该宽度先等比缩小
const JPEG_QUALITY = 50; // JPEG 质量 50 ≈ 体积减半

// 压缩单个附件。返回 { saved } 或 { skip: 原因 }；失败抛异常由调用方计数。
async function compressOne(att, dir) {
  const file = path.join(dir, att.storedName);
  if (!fs.existsSync(file)) return { skip: 'missing' };
  const before = fs.statSync(file).size;
  if (before < MIN_BYTES) return { skip: 'small' };

  const img = await Jimp.read(file);
  if (img.bitmap.width > MAX_WIDTH) img.resize(MAX_WIDTH, Jimp.AUTO);

  let mime = att.mime;
  let storedName = att.storedName;
  let buf;
  if (att.mime === 'image/png' && img.hasAlpha()) {
    // 带透明通道的 PNG 保持 PNG（缩放 + 最大压缩级别）
    img.deflateLevel(9);
    buf = await img.getBufferAsync(Jimp.MIME_PNG);
  } else if (att.mime === 'image/jpeg' || att.mime === 'image/jpg' || att.mime === 'image/png' || att.mime === 'image/bmp') {
    // 无透明 PNG / BMP / JPEG → JPEG 质量 50；非 jpg 扩展名改为 .jpg
    buf = await img.quality(JPEG_QUALITY).getBufferAsync(Jimp.MIME_JPEG);
    if (!/\.jpe?g$/i.test(storedName)) {
      mime = 'image/jpeg';
      storedName = storedName.replace(/\.[^.]+$/, '') + '.jpg';
    }
  } else {
    return { skip: 'format' }; // gif/webp 等不处理
  }
  if (buf.length >= before) return { skip: 'no-gain' }; // 没变小就不覆盖

  // 扩展名变化：先写新文件成功后再删旧文件；未变化：直接覆盖
  const newFile = path.join(dir, storedName);
  fs.writeFileSync(newFile, buf);
  if (storedName !== att.storedName) {
    try { fs.unlinkSync(file); } catch { /* 旧文件删除失败不阻断 */ }
  }

  const saved = before - buf.length;
  att.size = buf.length;
  att.mime = mime;
  att.storedName = storedName;
  att.compressed = true;
  await att.save();
  return { saved };
}

// 扫描并压缩全部超龄图片。options: { olderThanMonths, uploadsDir, logger }
async function compressOldImages(options = {}) {
  const months = options.olderThanMonths !== undefined ? options.olderThanMonths : MAX_AGE_MONTHS;
  const dir = options.uploadsDir || uploadsDir;
  const log = options.logger || ((m) => console.log(m));
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);

  const atts = await Attachment.findAll({
    where: { compressed: false, mime: { [Op.like]: 'image/%' } },
    include: [{ model: Issue, as: 'issue', attributes: ['id', 'createdAt'] }],
  });
  const targets = atts.filter((a) => a.issue && new Date(a.issue.createdAt) < cutoff);

  let compressed = 0;
  let skipped = 0;
  let failed = 0;
  let saved = 0;
  for (const att of targets) {
    try {
      const r = await compressOne(att, dir);
      if (r.skip) {
        att.compressed = true; // 标记跳过，避免每天重复扫描
        await att.save();
        skipped += 1;
      } else {
        compressed += 1;
        saved += r.saved;
      }
    } catch (e) {
      failed += 1;
      log(`[图片压缩] 附件#${att.id} 压缩失败: ${e.message}`);
    }
  }
  const msg = `[图片压缩] 超 ${months} 个月任务的图片：扫描 ${targets.length}，压缩 ${compressed}，跳过 ${skipped}，失败 ${failed}，节省 ${(saved / 1024 / 1024).toFixed(2)}MB`;
  log(msg);
  return { scanned: targets.length, compressed, skipped, failed, savedBytes: saved };
}

// 每日调度：启动 30 秒后首跑，之后每 24 小时一次
function scheduleImageCompression(logger) {
  const log = logger || ((m) => console.log(m));
  const run = () => compressOldImages({ logger: log }).catch((e) => log(`[图片压缩] 任务异常: ${e.message}`));
  setTimeout(run, 30 * 1000);
  setInterval(run, 24 * 60 * 60 * 1000);
}

module.exports = { compressOldImages, scheduleImageCompression, MAX_AGE_MONTHS, MIN_BYTES, MAX_WIDTH, JPEG_QUALITY };
