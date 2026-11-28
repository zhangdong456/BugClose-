const express = require('express');

// Express 4 不会自动捕获 async 路由/中间件抛出的 Promise 拒绝；
// 统一包装确保所有异常交给全局错误处理中间件，避免 Node 进程崩溃。
function asyncHandler(fn) {
  if (typeof fn !== 'function' || fn.length === 4) return fn;
  return function wrapped(req, res, next) {
    try {
      const ret = fn(req, res, next);
      if (ret && typeof ret.catch === 'function') {
        ret.catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}

function createRouter() {
  const router = express.Router();
  for (const method of ['get', 'post', 'put', 'patch', 'delete', 'all', 'use']) {
    const orig = router[method].bind(router);
    router[method] = (...args) => {
      const wrapped = args.map((arg) => (typeof arg === 'function' ? asyncHandler(arg) : arg));
      return orig(...wrapped);
    };
  }
  return router;
}

// 严格解析正整数（拒绝 NaN、0、负数、非纯数字如 "12abc"）
function parsePositiveInt(val) {
  if (val === undefined || val === null || val === '') return null;
  const s = String(val).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// 严格校验 YYYY-MM-DD 日期字符串
function isValidDateOnly(val) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

module.exports = { asyncHandler, createRouter, parsePositiveInt, isValidDateOnly };
