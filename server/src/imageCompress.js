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

let isCompressing = false;

// 压缩单个附件。返回 { saved } 或 { skip: 原因 }；失败抛异常由调用方计数。
async function compressOne(att, dir) {
  const safeName = path.basename(att.storedName || '');
  if (!safeName || safeName !== att.storedName) return { skip: 'invalid-name' };
  const file = path.join(dir, safeName);
  let stat;
  try {
    stat = await fs.promises.stat(file);
  } catch {
    return { skip: 'missing' };
  }
  const before = stat.size;
  if (before < MIN_BYTES) return { skip: 'small' };

  const img = await Jimp.read(file);
  if (img.bitmap.width > MAX_WIDTH) img.resize(MAX_WIDTH, Jimp.AUTO);

  let mime = att.mime;
  let storedName = safeName;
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

  const newFile = path.join(dir, storedName);
  const oldStoredName = att.storedName;
  const extChanged = storedName !== oldStoredName;

  if (extChanged) {
    // 扩展名变化：先写新文件 → 更新数据库 → 成功后删旧文件（写库失败或附件已被删则回滚删新文件，旧图完好无损）
    try {
      await fs.promises.writeFile(newFile, buf);
      const [affected] = await Attachment.update(
        { size: buf.length, mime, storedName, compressed: true },
        { where: { id: att.id } }
      );
      if (affected === 0) {
        await fs.promises.unlink(newFile).catch(() => {});
        return { skip: 'deleted' };
      }
    } catch (e) {
      await fs.promises.unlink(newFile).catch(() => {});
      throw e;
    }
    await fs.promises.unlink(file).catch(() => {});
  } else {
    // 扩展名未变化：先写临时文件再原子 rename 覆盖；期间若附件记录已被并发删除则放弃覆盖
    const tmpFile = `${newFile}.compress.tmp`;
    try {
      await fs.promises.writeFile(tmpFile, buf);
      const exists = await Attachment.findByPk(att.id, { attributes: ['id'] });
      if (!exists) {
        await fs.promises.unlink(tmpFile).catch(() => {});
        return { skip: 'deleted' };
      }
      await fs.promises.rename(tmpFile, newFile);
    } catch (e) {
      await fs.promises.unlink(tmpFile).catch(() => {});
      throw e;
    }
    await Attachment.update(
      { size: buf.length, mime, compressed: true },
      { where: { id: att.id } }
    );
  }

  return { saved: before - buf.length };
}

// 扫描并压缩全部超龄图片。options: { olderThanMonths, uploadsDir, logger }
async function compressOldImages(options = {}) {
  const log = options.logger || ((m) => console.log(m));
  if (isCompressing) {
    log('[图片压缩] 上一轮压缩仍在进行中，跳过本次触发');
    return { scanned: 0, compressed: 0, skipped: 0, failed: 0, savedBytes: 0, busy: true };
  }
  isCompressing = true;
  try {
    const months = options.olderThanMonths !== undefined ? options.olderThanMonths : MAX_AGE_MONTHS;
    const dir = options.uploadsDir || uploadsDir;
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - months);

    // 过滤下推到 SQL，避免把近 2 个月内的大量图片全部加载进内存
    const targets = await Attachment.findAll({
      where: { compressed: false, mime: { [Op.like]: 'image/%' } },
      include: [{
        model: Issue,
        as: 'issue',
        attributes: ['id', 'createdAt'],
        where: { createdAt: { [Op.lt]: cutoff } },
        required: true,
      }],
    });

    let compressed = 0;
    let skipped = 0;
    let failed = 0;
    let saved = 0;
    for (const att of targets) {
      try {
        const r = await compressOne(att, dir);
        if (r.skip) {
          if (r.skip !== 'deleted') {
            att.compressed = true; // 标记跳过，避免每天重复扫描
            await att.save();
          }
          skipped += 1;
        } else {
          compressed += 1;
          saved += r.saved;
        }
      } catch (e) {
        failed += 1;
        log(`[图片压缩] 附件#${att.id} 压缩失败: ${e.message}`);
      }
      // 每处理完一张图片让出事件循环，避免长时间阻塞在线 HTTP 请求
      await new Promise((resolve) => setImmediate(resolve));
    }
    const msg = `[图片压缩] 超 ${months} 个月任务的图片：扫描 ${targets.length}，压缩 ${compressed}，跳过 ${skipped}，失败 ${failed}，节省 ${(saved / 1024 / 1024).toFixed(2)}MB`;
    log(msg);
    return { scanned: targets.length, compressed, skipped, failed, savedBytes: saved };
  } finally {
    isCompressing = false;
  }
}

// 每日调度：启动 30 秒后首跑，之后每 24 小时一次
function scheduleImageCompression(logger) {
  const log = logger || ((m) => console.log(m));
  const run = () => compressOldImages({ logger: log }).catch((e) => log(`[图片压缩] 任务异常: ${e.message}`));
  setTimeout(run, 30 * 1000);
  setInterval(run, 24 * 60 * 60 * 1000);
}

module.exports = { compressOldImages, scheduleImageCompression, MAX_AGE_MONTHS, MIN_BYTES, MAX_WIDTH, JPEG_QUALITY };
