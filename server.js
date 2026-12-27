'use strict';

/**
 * 悠然融合菜餐厅 —— 官网 / 后台 / 在线支付 API
 *
 * 技术栈：Node.js + Express + 本地 JSON 文件
 * 说明：
 * 1. 主站数据保存在 data/*.json，储值账本使用本地 SQLite。
 * 2. 支付接口为在线支付流程，暂未接入第三方支付渠道。
 * 3. 管理员口令在服务端配置；
 *    生产环境建议改用数据库账号、密码哈希、Session / JWT 和 HTTPS。
 */

const express = require('express');
const compression = require('compression');
const multer = require('multer');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const http = require('http');

const app = express();


// ---------------------------------------------------------------------------
// 储值礼遇同源桥接：/sv-api/* -> 本机储值服务（127.0.0.1:4390）/api/*
// 原官网其余功能不依赖该服务；即使储值服务暂时不可用，官网照常运行。
// ---------------------------------------------------------------------------
const STORED_VALUE_API_ORIGIN = process.env.STORED_VALUE_API_ORIGIN || 'http://127.0.0.1:4390';
let storedValueApiTarget = null;
try { storedValueApiTarget = new URL(STORED_VALUE_API_ORIGIN); } catch (error) {
  console.error('[stored-value bridge] invalid STORED_VALUE_API_ORIGIN:', STORED_VALUE_API_ORIGIN);
}
function proxyStoredValueApi(req, res) {
  if (!storedValueApiTarget) {
    res.status(503).json({ success: false, message: '储值服务暂不可用，请稍后再试', code: 'STORED_VALUE_UNAVAILABLE' });
    return;
  }
  const headers = { ...req.headers, host: storedValueApiTarget.host };
  if (headers['accept-encoding']) delete headers['accept-encoding'];
  const proxyReq = http.request({
    protocol: storedValueApiTarget.protocol,
    hostname: storedValueApiTarget.hostname,
    port: storedValueApiTarget.port || 80,
    method: req.method,
    path: (req.url && req.url.startsWith('/api/')) ? req.url : `/api${req.url && req.url.startsWith('/') ? req.url : `/${req.url || ''}`}`,
    headers,
    timeout: 30000
  }, (upstream) => {
    const responseHeaders = { ...upstream.headers };
    delete responseHeaders.connection;
    delete responseHeaders['keep-alive'];
    delete responseHeaders['transfer-encoding'];
    if (res.destroyed) { upstream.resume(); return; }
    res.writeHead(upstream.statusCode || 502, responseHeaders);
    upstream.pipe(res);
  });
  proxyReq.on('timeout', () => proxyReq.destroy(new Error('stored-value upstream timeout')));
  proxyReq.on('error', (error) => {
    if (res.headersSent || res.destroyed) { if (!res.destroyed) res.destroy(); return; }
    console.error('[stored-value bridge]', error.code || error.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ success: false, message: '储值服务暂不可用，请稍后再试', code: 'STORED_VALUE_UNAVAILABLE' }));
  });
  req.on('aborted', () => proxyReq.destroy());
  req.pipe(proxyReq);
}
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.YOURAN_DATA || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const UPLOAD_URL_PREFIX = '/uploads/dishes/';

// ⚠️ 生产环境请替换为更安全的身份认证方案。
// 至尊会员（最高权限账号对应主界面身份）：唯一会籍、全功能、全价格归零。
const SUPREME_MEMBER_PHONE = '13800000004';
const SUPREME_DISPLAY_NAME = '刘总';

const DATA_FILES = {
  menu: path.join(DATA_DIR, 'menu.json'),
  categories: path.join(DATA_DIR, 'categories.json'),
  reservations: path.join(DATA_DIR, 'reservations.json'),
  orders: path.join(DATA_DIR, 'orders.json'),
  dailyRecords: path.join(DATA_DIR, 'daily-records.json'),
  chefRequests: path.join(DATA_DIR, 'chef-requests.json'),
  members: path.join(DATA_DIR, 'members.json'),
  memberDeletions: path.join(DATA_DIR, 'member-deletions.json'),
  events: path.join(DATA_DIR, 'events.json'),
  notifications: path.join(DATA_DIR, 'notifications.json')
};

const DEFAULT_CATEGORIES = [
  { id: 'appetizer', name_zh: '前菜', name_en: 'Starters', icon: '🥗', isDrink: false, builtin: true },
  { id: 'main', name_zh: '主菜', name_en: 'Mains', icon: '🍖', isDrink: false, builtin: true },
  { id: 'dessert', name_zh: '甜品', name_en: 'Desserts', icon: '🍮', isDrink: false, builtin: true },
  { id: 'drink', name_zh: '饮品', name_en: 'Drinks', icon: '🥤', isDrink: true, builtin: true },
  { id: 'special', name_zh: '特殊', name_en: 'Specials', icon: '✨', isDrink: false, builtin: true }
];
const BUILTIN_CATEGORY_IDS = new Set(DEFAULT_CATEGORIES.map((category) => category.id));

const DRINK_TEMPERATURES = new Set(['iced', 'room', 'hot']);
const DRINK_ICE_LEVELS = new Set(['normal', 'less', 'none']);
const DRINK_SUGAR_LEVELS = new Set(['standard', 'less', 'half', 'low', 'none']);
const CHEF_MOOD_MENU_ID = 'dish_299ac8f8-9453-4a93-95b6-420c20d7c7e6';
const CHEF_MOOD_NAMES = new Set(['主厨的小心情', '主厨的小心思']);
const RESERVATION_STATUSES = new Set(['pending', 'confirmed', 'declined']);
// 每道菜最多 3 张图片
const MAX_DISH_IMAGES = 3;
// 每日接待容量：包厢 4 间/天（每间 6-10 人），外场 25 座/天
const CAPACITY = {
  privateRoomsPerDay: 4,
  privateRoomMinGuests: 6,
  privateRoomMaxGuests: 10,
  outsideSeatsPerDay: 25
};

/** 6 人及以上安排包厢，1-5 人为外场座位。 */
function seatingTypeForGuests(guests) {
  return Number(guests) >= CAPACITY.privateRoomMinGuests ? 'private' : 'outside';
}

/** 兼容旧数据：没有 seatType 时按人数推断。 */
function reservationSeatType(row) {
  if (row && (row.seatType === 'private' || row.seatType === 'outside')) {
    return row.seatType;
  }
  return seatingTypeForGuests(row && row.guests);
}

/** 统计某天的已用容量；declined 的预订不占用名额。 */
function summarizeCapacity(rows, date, ignoreId = null) {
  let rooms = 0;
  let seats = 0;

  (rows || []).forEach((row) => {
    if (!row || row.date !== date) return;
    if (ignoreId && row.id === ignoreId) return;
    if (row.status === 'declined') return;
    if (reservationSeatType(row) === 'private') rooms += 1;
    else seats += Number(row.guests) || 0;
  });

  return {
    date,
    privateRooms: {
      used: rooms,
      limit: CAPACITY.privateRoomsPerDay,
      remaining: Math.max(0, CAPACITY.privateRoomsPerDay - rooms),
      minGuests: CAPACITY.privateRoomMinGuests,
      maxGuests: CAPACITY.privateRoomMaxGuests
    },
    outsideSeats: {
      used: seats,
      limit: CAPACITY.outsideSeatsPerDay,
      remaining: Math.max(0, CAPACITY.outsideSeatsPerDay - seats)
    }
  };
}

/** 校验容量，不足时抛出 409。 */
function assertCapacity(rows, { date, seatType, guests, ignoreId = null }) {
  const capacity = summarizeCapacity(rows, date, ignoreId);

  if (seatType === 'private' && capacity.privateRooms.remaining <= 0) {
    throw new ApiError(
      409,
      `该日期包厢已满（每天 ${CAPACITY.privateRoomsPerDay} 间），请选择其他日期或致电餐厅`
    );
  }
  if (seatType === 'outside' && capacity.outsideSeats.remaining < guests) {
    throw new ApiError(
      409,
      capacity.outsideSeats.remaining > 0
        ? `该日期外场仅剩 ${capacity.outsideSeats.remaining} 个座位，请调整人数或选择其他日期`
        : '该日期外场座位已满，请选择其他日期或致电餐厅'
    );
  }
  return capacity;
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** 包装异步路由，确保异常能进入统一错误处理中间件。 */
function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function sendSuccess(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}

function sendError(res, message, status = 400) {
  return res.status(status).json({ success: false, message });
}

/** 金额统一保留两位小数，避免浮点误差。 */
function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function randomId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function nowIso() {
  return new Date().toISOString();
}

// 餐厅营业日按上海时区计算；订单、流水和日结记录统一使用这个日期口径。
const BUSINESS_TIME_ZONE = 'Asia/Shanghai';

/** 把 ISO 时间转换为上海时区的营业日期：YYYY-MM-DD。 */
function dateKeyInBusinessZone(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const pick = (type) => {
    const item = parts.find((part) => part.type === type);
    return item ? item.value : '';
  };
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** 取上海时区的今天，格式 YYYY-MM-DD。 */
function todayLocal() {
  return dateKeyInBusinessZone(new Date());
}

/** 点餐记录的营业日期：下单时间所在营业日；老数据自动推导。 */
function orderDateOf(order) {
  if (order && isValidDateString(order.orderDate)) return order.orderDate;
  return order && order.createdAt ? dateKeyInBusinessZone(order.createdAt) : '';
}

/** 流水的营业日期：支付时间所在营业日；老数据自动推导。 */
function paidDateOf(order) {
  if (order && isValidDateString(order.paidDate)) return order.paidDate;
  return order && order.paidAt ? dateKeyInBusinessZone(order.paidAt) : '';
}

/** 订单输出时带上由时间推导出的营业日期，方便后台按日期查询与展示。 */
function serializeOrder(order) {
  return {
    ...order,
    orderDate: orderDateOf(order),
    paidDate: order.paidAt ? paidDateOf(order) : null
  };
}

/** 判断订单条目是否为「主厨的小心情」（兼容旧称「主厨的小心思」）。 */
function isChefMoodItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.menuId === CHEF_MOOD_MENU_ID || item.menu_id === CHEF_MOOD_MENU_ID) return true;
  return [item.name, item.name_zh, item.nameZh, item.menuName]
    .some((name) => typeof name === 'string' && CHEF_MOOD_NAMES.has(name.trim()));
}

function orderHasChefMood(order) {
  return Boolean(order && Array.isArray(order.items) && order.items.some(isChefMoodItem));
}

/** 主厨的小心情由顾客自己定价：必须是菜品价格区间内的整数金额。 */
function normalizeChefCustomPrice(value, dish) {
  const min = roundMoney(Number(dish.price) || 0);
  const max = roundMoney(Number(dish.price_max) || min);
  const price = Number(value);
  if (!Number.isFinite(price) || !Number.isInteger(price) || price < min || price > max) {
    throw new ApiError(400, `「主厨的小心情」的价格需为 ${min}–${max} 元的整数`);
  }
  return roundMoney(price);
}

/** 主厨定制的勾选项：去重、限长、限量。 */
function normalizeChefChoices(value, fieldName, { maxCount = 12, maxLength = 24 } = {}) {
  if (value === undefined || value === null || value === '') return [];
  let list;
  if (Array.isArray(value)) list = value;
  else if (typeof value === 'string') list = value.split(/[,，]/);
  else throw new ApiError(400, `${fieldName}格式不正确`);

  const result = [];
  for (const raw of list) {
    if (typeof raw !== 'string') throw new ApiError(400, `${fieldName}格式不正确`);
    const text = raw.trim();
    if (!text) continue;
    if (text.length > maxLength) {
      throw new ApiError(400, `${fieldName}单项不能超过 ${maxLength} 个字符`);
    }
    if (!result.includes(text)) result.push(text);
  }
  if (result.length > maxCount) {
    throw new ApiError(400, `${fieldName}最多选择 ${maxCount} 项`);
  }
  return result;
}

/** 顾客端打开「主厨来电」页面时只需要订单的有限信息。 */
function serializeChefCallOrder(order) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    customerName: order.customerName,
    phone: order.phone,
    total: order.total,
    status: order.status,
    createdAt: order.createdAt || null,
    paidAt: order.paidAt || null,
    paidDate: order.paidAt ? paidDateOf(order) : null,
    items: (Array.isArray(order.items) ? order.items : []).map((item) => ({
      name: item.name || item.name_zh || '',
      name_en: item.name_en || '',
      quantity: item.quantity
    }))
  };
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** 必填字符串：去除首尾空白，限制长度。 */
function requireText(value, fieldName, maxLength) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${fieldName}不能为空`);
  }
  const text = value.trim();
  if (!text) {
    throw new ApiError(400, `${fieldName}不能为空`);
  }
  if (text.length > maxLength) {
    throw new ApiError(400, `${fieldName}不能超过 ${maxLength} 个字符`);
  }
  return text;
}

/** 选填字符串：空值转为空字符串。 */
function optionalText(value, fieldName, maxLength) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new ApiError(400, `${fieldName}格式不正确`);
  }
  const text = value.trim();
  if (text.length > maxLength) {
    throw new ApiError(400, `${fieldName}不能超过 ${maxLength} 个字符`);
  }
  return text;
}

/**
 * 手机号校验：允许国际区号 +、空格和短横线，至少 6 位数字字符。
 * 采用基础格式校验。
 */
function requirePhone(value) {
  const phone = requireText(value, '手机号', 24);
  if (!/^\+?\d(?:[\d -]{4,17}\d)?$/.test(phone)) {
    throw new ApiError(400, '手机号格式不正确');
  }
  return phone;
}

function requireInteger(value, fieldName, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new ApiError(400, `${fieldName}必须是 ${min}-${max} 之间的整数`);
  }
  return number;
}

function normalizeTags(value) {
  if (value === undefined || value === null || value === '') return [];

  let rawTags;
  if (Array.isArray(value)) {
    rawTags = value;
  } else if (typeof value === 'string') {
    rawTags = value.split(/[,，]/);
  } else {
    throw new ApiError(400, '标签格式不正确');
  }

  const tags = [];
  for (const raw of rawTags) {
    if (typeof raw !== 'string') {
      throw new ApiError(400, '标签格式不正确');
    }
    const tag = raw.trim();
    if (!tag) continue;
    if (tag.length > 24) {
      throw new ApiError(400, '单个标签不能超过 24 个字符');
    }
    if (!tags.includes(tag)) tags.push(tag);
  }

  if (tags.length > 8) {
    throw new ApiError(400, '每道菜最多设置 8 个标签');
  }
  return tags;
}

function normalizePrice(value) {
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) {
    throw new ApiError(400, '价格必须是大于 0 的数字');
  }
  if (price > 99999) {
    throw new ApiError(400, '价格不能超过 99999');
  }
  return roundMoney(price);
}

/**
 * 时价 / 待定价格：新菜可以先不公布价格，由后台填写后再开售。
 * 待定菜品不能加入购物车，也不能被下单接口结算。
 */
function isPricePendingDish(dish) {
  return Boolean(dish && (dish.price_pending === true || !(Number(dish.price) > 0)));
}

/** 最高价是选填的展示价格，不能低于最低价。 */
function normalizePriceMax(value, price) {
  if (value === undefined || value === null || value === '') return null;
  const max = Number(value);
  if (!Number.isFinite(max) || max <= 0) {
    throw new ApiError(400, '最高价格式不正确');
  }
  if (max < price) {
    throw new ApiError(400, '最高价不能低于最低价');
  }
  if (max > 99999) {
    throw new ApiError(400, '价格不能超过 99999');
  }
  return roundMoney(max);
}

/** 价格档位：最多 8 个，用于「价格区间」菜品让顾客选择具体档位。 */
const MAX_PRICE_TIERS = 8;

function normalizePriceTiers(value, existingTiers = []) {
  if (value === undefined || value === null) {
    return Array.isArray(existingTiers) ? existingTiers.slice(0, MAX_PRICE_TIERS) : [];
  }

  let list = value;
  if (typeof value === 'string') {
    if (!value.trim()) return [];
    try {
      list = JSON.parse(value);
    } catch {
      throw new ApiError(400, '价格档位格式不正确');
    }
  }
  if (!Array.isArray(list)) {
    throw new ApiError(400, '价格档位格式不正确');
  }
  if (list.length > MAX_PRICE_TIERS) {
    throw new ApiError(400, `每道菜最多 ${MAX_PRICE_TIERS} 个价格档位`);
  }

  const usedIds = new Set();
  return list.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new ApiError(400, '价格档位格式不正确');
    }
    const labelZh = requireText(item.label_zh ?? item.labelZh, '档位名称', 40);
    const labelEn =
      optionalText(item.label_en ?? item.labelEn, '档位英文名称', 40) || labelZh;
    const price = normalizePrice(item.price);

    let id = String(item.id ?? '').trim();
    if (!id || usedIds.has(id)) id = randomId('tier');
    usedIds.add(id);

    return { id, label_zh: labelZh, label_en: labelEn, price };
  });
}

/** 下单时按档位 id 取价；未选档位则取最便宜的一档。 */
function resolveDishTier(dish, tierId) {
  const tiers = Array.isArray(dish.price_tiers) ? dish.price_tiers : [];
  if (!tiers.length) return null;

  if (tierId) {
    const found = tiers.find((tier) => tier.id === tierId);
    if (!found) {
      throw new ApiError(400, '所选价格档位不存在，请重新选择');
    }
    return found;
  }
  return tiers.slice().sort((a, b) => a.price - b.price)[0];
}

/** 校验饮品规格。旧版前端未传规格时，使用默认冰饮/正常冰/标准糖。 */
function normalizeDrinkOptions(value) {
  if (value === undefined || value === null) {
    return { temperature: 'iced', ice: 'normal', sugar: 'standard' };
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, '饮品规格格式不正确');
  }

  const temperature = value.temperature === undefined ? 'iced' : value.temperature;
  const sugar = value.sugar === undefined ? 'standard' : value.sugar;
  if (!DRINK_TEMPERATURES.has(temperature)) {
    throw new ApiError(400, '饮品温度选项不正确');
  }
  if (!DRINK_SUGAR_LEVELS.has(sugar)) {
    throw new ApiError(400, '饮品糖度选项不正确');
  }

  let ice = value.ice === undefined ? 'normal' : value.ice;
  if (!DRINK_ICE_LEVELS.has(ice)) {
    throw new ApiError(400, '饮品冰量选项不正确');
  }
  if (temperature !== 'iced') ice = 'none';

  return { temperature, ice, sugar };
}

/** 只允许本站上传目录或静态素材目录中的图片，防止写入外部 URL。 */
function normalizeStoredImage(value) {
  if (typeof value !== 'string') return null;
  if (value.startsWith(UPLOAD_URL_PREFIX) || value.startsWith('/assets/')) {
    return value;
  }
  return null;
}

const IMAGE_MIME_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const uploadStorage = multer.diskStorage({
  destination(req, file, callback) {
    fsp.mkdir(UPLOAD_DIR, { recursive: true })
      .then(() => callback(null, UPLOAD_DIR))
      .catch(callback);
  },
  filename(req, file, callback) {
    const extension = IMAGE_MIME_EXTENSIONS[file.mimetype] || '.jpg';
    callback(null, `dish-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${extension}`);
  }
});

const uploadDishImage = multer({
  storage: uploadStorage,
  limits: { fileSize: 8 * 1024 * 1024, files: MAX_DISH_IMAGES },
  fileFilter(req, file, callback) {
    if (!IMAGE_MIME_EXTENSIONS[file.mimetype]) {
      return callback(new ApiError(400, '仅支持 JPG、PNG 或 WebP 格式的菜品图片'));
    }
    return callback(null, true);
  }
});

// 菜品最多 3 张图片；同时兼容旧版单图字段 image。
const uploadDishImages = uploadDishImage.fields([
  { name: 'images', maxCount: MAX_DISH_IMAGES },
  { name: 'image', maxCount: 1 }
]);

function collectUploadedFiles(req) {
  if (!req.files) return [];
  if (Array.isArray(req.files)) return req.files;
  const list = [];
  if (Array.isArray(req.files.images)) list.push(...req.files.images);
  if (Array.isArray(req.files.image)) list.push(...req.files.image);
  return list;
}

/** 规范化图片数组：只保留本站上传或静态素材，去重。 */
function normalizeImageList(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  value.forEach((item) => {
    const url = normalizeStoredImage(item);
    if (url && !result.includes(url)) result.push(url);
  });
  return result;
}

/** 读取菜品已有图片，兼容旧的单图字段 image。 */
function existingDishImages(dish) {
  const list = normalizeImageList(dish && dish.images);
  if (!list.length) {
    const single = normalizeStoredImage(dish && dish.image);
    if (single) list.push(single);
  }
  return list;
}

function parseImageList(raw) {
  if (Array.isArray(raw)) return normalizeImageList(raw);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    return normalizeImageList(JSON.parse(raw));
  } catch {
    return [];
  }
}

async function removeUploadedImages(urls) {
  for (const url of urls) {
    await removeUploadedImage(url);
  }
}

function uploadedImageUrl(file) {
  return `${UPLOAD_URL_PREFIX}${file.filename}`;
}

/** 删除本系统上传的菜品图片；种子素材和其他静态文件不会被误删。 */
async function removeUploadedImage(imageUrl) {
  const normalized = normalizeStoredImage(imageUrl);
  if (!normalized || !normalized.startsWith(UPLOAD_URL_PREFIX)) return;

  const filename = path.basename(normalized);
  const absolutePath = path.join(UPLOAD_DIR, filename);
  if (!absolutePath.startsWith(`${UPLOAD_DIR}${path.sep}`)) return;

  try {
    await fsp.unlink(absolutePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[image cleanup failed]', absolutePath, error);
    }
  }
}

function buildMenuDish(payload, existing = {}, categoryIds = new Set()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ApiError(400, '请求体格式不正确');
  }

  // PUT 支持部分字段更新：未传字段沿用原值。
  const get = (field, fallback) =>
    Object.prototype.hasOwnProperty.call(payload, field) ? payload[field] : fallback;

  const category = requireText(get('category', existing.category), '分类', 80);
  if (!categoryIds.has(category)) {
    throw new ApiError(400, '所选分类不存在，请先在分类管理中创建');
  }

  // 价格档位优先：有档位时，最低价 / 最高价由档位自动推导。
  const priceTiers = normalizePriceTiers(
    get('price_tiers', existing.price_tiers),
    existing.price_tiers
  );
  let price = normalizePrice(get('price', existing.price));
  let priceMax = normalizePriceMax(get('price_max', existing.price_max), price);

  if (priceTiers.length) {
    const prices = priceTiers.map((tier) => tier.price);
    price = Math.min(...prices);
    priceMax = Math.max(...prices);
  }

  return {
    id: existing.id || randomId('dish'),
    category,
    name_zh: requireText(get('name_zh', existing.name_zh), '中文菜名', 80),
    name_en: requireText(get('name_en', existing.name_en), '英文菜名', 80),
    price,
    price_max: priceMax !== null && priceMax > price ? priceMax : null,
    price_tiers: priceTiers,
    price_pending: false,
    desc_zh: requireText(get('desc_zh', existing.desc_zh), '中文描述', 500),
    desc_en: requireText(get('desc_en', existing.desc_en), '英文描述', 500),
    tags: normalizeTags(get('tags', existing.tags || []))
  };
}

function toBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return value === true || value === 'true' || value === '1' || value === 1;
}

function buildCategory(payload, existing = null) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ApiError(400, '请求体格式不正确');
  }
  const get = (field, fallback) =>
    Object.prototype.hasOwnProperty.call(payload, field) ? payload[field] : fallback;

  const iconValue = get('icon', existing ? existing.icon : '');
  const icon = typeof iconValue === 'string' && iconValue.trim()
    ? Array.from(iconValue.trim()).slice(0, 4).join('')
    : (existing && existing.icon) || '🏷️';

  return {
    id: existing ? existing.id : randomId('cat'),
    name_zh: requireText(get('name_zh', existing && existing.name_zh), '中文分类名', 40),
    name_en: requireText(get('name_en', existing && existing.name_en), '英文分类名', 40),
    icon,
    isDrink: toBoolean(get('isDrink', existing ? existing.isDrink : false)),
    builtin: Boolean(existing ? existing.builtin : false)
  };
}

// ---------------------------------------------------------------------------
// JSON 文件读写
// ---------------------------------------------------------------------------

/**
 * 所有写操作串行执行，避免并发请求互相覆盖。
 * 写入采用「临时文件 + rename」，降低进程中断导致 JSON 损坏的风险。
 */
let mutationQueue = Promise.resolve();

async function readJson(file) {
  const raw = await fsp.readFile(file, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`${path.basename(file)} 的内容必须是 JSON 数组`);
  }
  return parsed;
}

async function writeJsonAtomic(file, data) {
  const tempFile = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.writeFile(tempFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fsp.rename(tempFile, file);
}

function mutateJson(file, mutator) {
  const task = mutationQueue.then(async () => {
    const rows = await readJson(file);
    const result = await mutator(rows);
    await writeJsonAtomic(file, rows);
    return result;
  });

  // 失败不能阻塞后续写入队列。
  mutationQueue = task.catch(() => {});
  return task;
}

async function ensureDataFiles() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
  for (const [name, file] of Object.entries(DATA_FILES)) {
    try {
      await fsp.access(file, fs.constants.F_OK);
    } catch {
      const seed = ['categories', 'menu'].includes(name)
        ? JSON.parse(await fsp.readFile(path.join(__dirname, 'demo', name + '.json'), 'utf8'))
        : name === 'events' ? createDefaultEvents() : [];
      await fsp.writeFile(file, `${JSON.stringify(seed, null, 2)}\n`, 'utf8');
    }
  }
  await ensureEventsReady();

  // 兼容旧版本：分类文件为空时恢复内置分类；缺失的内置分类自动补齐到末尾。
  const categories = await readJson(DATA_FILES.categories);
  if (categories.length === 0) {
    await writeJsonAtomic(DATA_FILES.categories, DEFAULT_CATEGORIES);
    return;
  }

  const existingIds = new Set(categories.map((category) => category.id));
  const missing = DEFAULT_CATEGORIES.filter((category) => !existingIds.has(category.id));
  if (missing.length) {
    await writeJsonAtomic(DATA_FILES.categories, [...categories, ...missing]);
  }
}

function createDefaultEvents() {
  const now = nowIso();
  return [
    {
      id: 'chefParty',
      kind: 'party',
      title_zh: '主厨的 Party',
      title_en: "Chef's Party",
      description_zh: '每月逢五之夜，赴一席主厨精选晚宴；每次仅设五席。',
      description_en: "On the 5th, 15th and 25th evenings of each month, join the chef for an intimate private dinner. Only five seats per evening.",
      price: 50000,
      sessionCapacity: 5,
      active: true,
      perMemberPerMonth: 1,
      reservations: [],
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'miLunch',
      kind: 'lunch',
      title_zh: '米总的午餐',
      title_en: 'Lunch with Mr. Mi',
      description_zh: '四时之初，与洋洋奶茶店 CEO 米总共赴一席清欢；线下拍卖席位仅限至臻典藏（累计消费满 ¥500,000）及以上会员参与。',
      description_en: 'At the beginning of each season, share a quiet lunch with Yangyang Milk Tea CEO Mr. Mi. Auction seats are open to Legacy Circle members (cumulative spending of ¥500,000 or more) and above.',
      annualQuota: 4,
      active: true,
      schedule_zh: '四时之初（3月1日 / 6月1日 / 9月1日 / 12月1日）晚上 · 餐厅水吧台 · 线下拍卖',
      schedule_en: 'Beginning of each season (Mar 1 / Jun 1 / Sep 1 / Dec 1), evening · Restaurant water bar · Offline auction',
      reservations: [],
      invitations: [],
      createdAt: now,
      updatedAt: now
    }
  ];
}

/** 确保活动配置文件存在两个内置活动，并补齐后续版本新增字段（不覆盖后台已修改的值）。 */
async function ensureEventsReady() {
  const defaults = createDefaultEvents();
  const events = await readJson(DATA_FILES.events);
  let changed = false;

  for (const fallback of defaults) {
    let event = events.find((row) => row && row.id === fallback.id);
    if (!event) {
      events.push(fallback);
      changed = true;
      continue;
    }
    for (const key of Object.keys(fallback)) {
      if (key === 'reservations' || key === 'invitations') {
        if (!Array.isArray(event.reservations)) {
          event.reservations = [];
          changed = true;
        }
      } else if (event[key] === undefined) {
        event[key] = fallback[key];
        changed = true;
      }
    }
    if (event.kind === 'party') {
      if (!Number.isFinite(Number(event.price)) || Number(event.price) < 0) {
        event.price = 50000;
        changed = true;
      }
      if (!Number.isInteger(Number(event.sessionCapacity)) || Number(event.sessionCapacity) < 0) {
        event.sessionCapacity = 5;
        changed = true;
      }
      if (typeof event.active !== 'boolean') {
        event.active = true;
        changed = true;
      }
    }
    if (event.kind === 'lunch') {
      if (!Number.isInteger(Number(event.annualQuota)) || Number(event.annualQuota) < 0) {
        event.annualQuota = 4;
        changed = true;
      }
      if (!event.schedule_zh || event.schedule_zh === '每月 1 号晚上 · 餐厅水吧台 · 线下拍卖'
        || event.schedule_zh === '每年 3月1日、6月1日、9月1日、12月1日晚上 · 餐厅水吧台 · 线下拍卖') {
        event.schedule_zh = fallback.schedule_zh;
        changed = true;
      }
      if (!event.schedule_en || event.schedule_en === 'Evening of the 1st of each month · Restaurant water bar · Offline auction'
        || event.schedule_en === 'Evenings of Mar 1, Jun 1, Sep 1 and Dec 1 · Restaurant water bar · Offline auction') {
        event.schedule_en = fallback.schedule_en;
        changed = true;
      }
      if (typeof event.active !== 'boolean') {
        event.active = true;
        changed = true;
      }
    }
  }

  if (changed || !events.length) await writeJsonAtomic(DATA_FILES.events, events);
}

function newestFirst(rows) {
  return [...rows].sort((a, b) => {
    const aTime = Date.parse(a.createdAt) || 0;
    const bTime = Date.parse(b.createdAt) || 0;
    return bTime - aTime;
  });
}

// ---------------------------------------------------------------------------
// 中间件
// ---------------------------------------------------------------------------

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// 储值礼遇 API（挂在 body parser 之前，原样转发 JSON 请求体与 Authorization）。
app.use('/sv-api', proxyStoredValueApi);
app.use(UPLOAD_URL_PREFIX, express.static(UPLOAD_DIR));

app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(compression());

// 静态资源：index.html / admin.html / style.css / app.js / admin.js / locales
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ['html'],
    etag: true,
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}uploads${path.sep}`)) {
        // 上传图片文件名唯一，可以长期缓存。
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (/\.(css|js)$/i.test(filePath)) {
        // 代码仍在持续迭代，短缓存兼顾速度和更新。
        res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      } else if (/\.(png|jpe?g|webp|svg|woff2?)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      } else {
        // HTML 和语言包每次协商缓存，避免更新文案后浏览器仍用旧版本。
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  })
);

/**
 * 管理接口鉴权。
 * 使用储值后台签发的会话，只允许两种内置管理身份进入运营台。
 */
function requireAdmin(req, res, next) {
  const admin = app.locals.sessionAdmin?.(req.get('X-Admin-Key'));
  if (!admin || admin.role !== 'superadmin' || !['admin', 'demo_supreme'].includes(admin.username)) {
    return sendError(res, '无权限', 401);
  }
  return next();
}

// 动态接口不使用浏览器缓存，确保后台改价、换图后前台立即拿到最新数据。
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// 原站后台已登录管理员 -> 换取储值账房会话（仅本机桥接，共享密钥由 启动器随机生成）。
// 这样原后台的「储值账房」标签页无需二次输入密码，也不向浏览器暴露桥接密钥。
app.post('/api/admin/stored-value-sso', requireAdmin, (req, res) => {
  const bridgeSecret = process.env.STORED_VALUE_BRIDGE_SECRET || '';
  if (!bridgeSecret || !storedValueApiTarget) {
    res.status(503).json({ success: false, message: '储值后台桥接尚未配置，请使用独立入口登录', code: 'STORED_VALUE_SSO_UNAVAILABLE' });
    return;
  }
  const payload = Buffer.from('{}');
  const upstreamReq = http.request({
    protocol: storedValueApiTarget.protocol,
    hostname: storedValueApiTarget.hostname,
    port: storedValueApiTarget.port || 80,
    method: 'POST',
    path: '/api/admin/sso?username=admin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Content-Length': payload.length,
      'X-Youran-Bridge-Secret': bridgeSecret
    },
    timeout: 10000
  }, (upstream) => {
    const chunks = [];
    upstream.on('data', (chunk) => chunks.push(chunk));
    upstream.on('end', () => {
      if (res.headersSent || res.destroyed) return;
      res.status(upstream.statusCode || 502);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(Buffer.concat(chunks));
    });
  });
  upstreamReq.on('timeout', () => upstreamReq.destroy(new Error('stored-value sso timeout')));
  upstreamReq.on('error', (error) => {
    if (res.headersSent || res.destroyed) return;
    console.error('[stored-value sso bridge]', error.code || error.message);
    res.status(503).json({ success: false, message: '储值后台暂时无法连接，请稍后再试', code: 'STORED_VALUE_SSO_UNAVAILABLE' });
  });
  upstreamReq.end(payload);
});

// ---------------------------------------------------------------------------
// 分类 API
// ---------------------------------------------------------------------------

function categoryNamesConflict(rows, nameZh, nameEn, excludeId = null) {
  const zh = String(nameZh || '').trim().toLowerCase();
  const en = String(nameEn || '').trim().toLowerCase();
  return rows.some((row) => {
    if (excludeId && row.id === excludeId) return false;
    return String(row.name_zh || '').trim().toLowerCase() === zh
      || String(row.name_en || '').trim().toLowerCase() === en;
  });
}

app.get(
  '/api/categories',
  asyncRoute(async (req, res) => {
    const categories = await readJson(DATA_FILES.categories);
    return sendSuccess(res, categories);
  })
);

app.post(
  '/api/categories',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const category = buildCategory(req.body);
    await mutateJson(DATA_FILES.categories, (categories) => {
      if (categoryNamesConflict(categories, category.name_zh, category.name_en)) {
        throw new ApiError(400, '分类名称已存在');
      }
      categories.push(category);
    });
    return sendSuccess(res, category, 201);
  })
);

// 分类排序（后台调整前菜 / 主菜 / 甜品 / 饮品 / 特殊等顺序）
app.put(
  '/api/categories/order',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rawIds = req.body && req.body.ids;
    if (!Array.isArray(rawIds) || !rawIds.length) {
      throw new ApiError(400, '排序数据不正确');
    }
    const ids = rawIds.map((id) => String(id));
    if (new Set(ids).size !== ids.length) {
      throw new ApiError(400, '排序数据包含重复分类');
    }

    let ordered = null;
    await mutateJson(DATA_FILES.categories, (rows) => {
      const byId = new Map(rows.map((category) => [category.id, category]));
      const missing = ids.find((id) => !byId.has(id));
      if (missing) {
        throw new ApiError(400, `分类不存在：${missing}`);
      }
      const next = ids.map((id) => byId.get(id));
      rows.forEach((category) => {
        if (!ids.includes(category.id)) next.push(category);
      });
      rows.length = 0;
      rows.push(...next);
      ordered = rows;
    });

    return sendSuccess(res, ordered);
  })
);

app.put(
  '/api/categories/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let updated = null;
    await mutateJson(DATA_FILES.categories, (categories) => {
      const index = categories.findIndex((category) => category.id === req.params.id);
      if (index === -1) throw new ApiError(404, '分类不存在');
      const next = buildCategory(req.body, categories[index]);
      if (categoryNamesConflict(categories, next.name_zh, next.name_en, next.id)) {
        throw new ApiError(400, '分类名称已存在');
      }
      categories[index] = next;
      updated = next;
    });
    return sendSuccess(res, updated);
  })
);

app.delete(
  '/api/categories/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const categories = await readJson(DATA_FILES.categories);
    const category = categories.find((row) => row.id === req.params.id);
    if (!category) throw new ApiError(404, '分类不存在');
    if (category.builtin || BUILTIN_CATEGORY_IDS.has(category.id)) {
      throw new ApiError(400, '内置分类不能删除');
    }
    const menu = await readJson(DATA_FILES.menu);
    if (menu.some((dish) => dish.category === category.id)) {
      throw new ApiError(400, '该分类下还有菜品，不能删除');
    }
    await mutateJson(DATA_FILES.categories, (rows) => {
      const index = rows.findIndex((row) => row.id === category.id);
      if (index !== -1) rows.splice(index, 1);
    });
    return sendSuccess(res, category);
  })
);

// ---------------------------------------------------------------------------
// 菜单 API
// ---------------------------------------------------------------------------

app.get(
  '/api/menu',
  asyncRoute(async (req, res) => {
    const menu = await readJson(DATA_FILES.menu);
    return sendSuccess(res, menu);
  })
);

app.post(
  '/api/menu',
  requireAdmin,
  uploadDishImages,
  asyncRoute(async (req, res) => {
    const newImageUrls = collectUploadedFiles(req).map(uploadedImageUrl);
    if (newImageUrls.length > MAX_DISH_IMAGES) {
      await removeUploadedImages(newImageUrls);
      throw new ApiError(400, `每道菜最多上传 ${MAX_DISH_IMAGES} 张图片`);
    }

    try {
      const categories = await readJson(DATA_FILES.categories);
      const categoryIds = new Set(categories.map((category) => category.id));
      const dish = buildMenuDish(req.body, {}, categoryIds);
      dish.images = newImageUrls;
      dish.image = newImageUrls[0] || null;
      await mutateJson(DATA_FILES.menu, (menu) => {
        menu.push(dish);
      });
      return sendSuccess(res, dish, 201);
    } catch (error) {
      await removeUploadedImages(newImageUrls);
      throw error;
    }
  })
);

app.put(
  '/api/menu/:id',
  requireAdmin,
  uploadDishImages,
  asyncRoute(async (req, res) => {
    const newImageUrls = collectUploadedFiles(req).map(uploadedImageUrl);
    const hasKeepImages = Object.prototype.hasOwnProperty.call(req.body, 'keepImages');
    const shouldRemoveImage = String(req.body.removeImage || '').toLowerCase() === 'true';
    const categories = await readJson(DATA_FILES.categories);
    const categoryIds = new Set(categories.map((category) => category.id));
    let updated = null;
    let oldImages = [];

    try {
      await mutateJson(DATA_FILES.menu, (menu) => {
        const index = menu.findIndex((dish) => dish.id === req.params.id);
        if (index === -1) {
          throw new ApiError(404, '菜品不存在');
        }

        const existing = menu[index];
        oldImages = existingDishImages(existing);
        updated = buildMenuDish(req.body, existing, categoryIds);

        let finalImages;
        if (hasKeepImages) {
          // 只允许保留原属于该菜品的图片，再按顺序拼接新上传的图片。
          const keep = parseImageList(req.body.keepImages).filter((url) =>
            oldImages.includes(url) || newImageUrls.includes(url)
          );
          finalImages = [...keep, ...newImageUrls];
        } else if (newImageUrls.length) {
          finalImages = shouldRemoveImage ? [...newImageUrls] : [...oldImages, ...newImageUrls];
        } else {
          finalImages = shouldRemoveImage ? [] : [...oldImages];
        }

        // 去重后限制为最多 3 张。
        finalImages = finalImages.filter((url, i) => finalImages.indexOf(url) === i);
        if (finalImages.length > MAX_DISH_IMAGES) {
          throw new ApiError(400, `每道菜最多 ${MAX_DISH_IMAGES} 张图片`);
        }

        updated.images = finalImages;
        updated.image = finalImages[0] || null;
        menu[index] = updated;
      });
    } catch (error) {
      await removeUploadedImages(newImageUrls);
      throw error;
    }

    // 数据保存成功后再删除不再引用的旧图。
    const removedImages = oldImages.filter((url) => !updated.images.includes(url));
    await removeUploadedImages(removedImages);
    return sendSuccess(res, updated);
  })
);

app.delete(
  '/api/menu/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.menu, (menu) => {
      const index = menu.findIndex((dish) => dish.id === req.params.id);
      if (index === -1) {
        throw new ApiError(404, '菜品不存在');
      }
      removed = menu.splice(index, 1)[0];
    });
    await removeUploadedImages(existingDishImages(removed));
    return sendSuccess(res, { id: removed.id });
  })
);

// ---------------------------------------------------------------------------
// 预订 API
// ---------------------------------------------------------------------------

app.post(
  '/api/reservations',
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const name = requireText(body.name, '姓名', 50);
    const phone = requirePhone(body.phone);
    const date = requireText(body.date, '预订日期', 10);
    const time = requireText(body.time, '预订时间', 5);
    const guests = Number(body.guests);
    const note = optionalText(body.note, '备注', 500);

    if (!Number.isInteger(guests) || guests < 1) {
      throw new ApiError(400, `人数必须是 1-${CAPACITY.privateRoomMaxGuests} 之间的整数`);
    }

    if (!isValidDateString(date)) {
      throw new ApiError(400, '预订日期格式不正确，应为 YYYY-MM-DD');
    }
    if (date < todayLocal()) {
      throw new ApiError(400, '预订日期不能早于今天');
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new ApiError(400, '预订时间格式不正确，应为 HH:mm');
    }
    if (guests > CAPACITY.privateRoomMaxGuests) {
      throw new ApiError(
        400,
        `包厢最多接待 ${CAPACITY.privateRoomMaxGuests} 人，更多人数请致电餐厅`
      );
    }

    const seatType = seatingTypeForGuests(guests);
    let reservation = null;

    await mutateJson(DATA_FILES.reservations, (rows) => {
      assertCapacity(rows, { date, seatType, guests });

      reservation = {
        id: randomId('res'),
        name,
        phone,
        date,
        time,
        guests,
        seatType,
        note,
        status: 'pending',
        createdAt: nowIso()
      };
      rows.push(reservation);
    });

    return sendSuccess(res, reservation, 201);
  })
);

// 查询某天的剩余接待容量（前台预订表单使用）
app.get(
  '/api/reservations/availability',
  asyncRoute(async (req, res) => {
    const date = String(req.query.date || '');
    if (!isValidDateString(date)) {
      throw new ApiError(400, '日期格式不正确，应为 YYYY-MM-DD');
    }
    const rows = await readJson(DATA_FILES.reservations);
    return sendSuccess(res, summarizeCapacity(rows, date));
  })
);

app.get(
  '/api/reservations',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rows = await readJson(DATA_FILES.reservations);
    return sendSuccess(res, newestFirst(rows));
  })
);

app.delete(
  '/api/reservations/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.reservations, (rows) => {
      const index = rows.findIndex((row) => row.id === req.params.id);
      if (index === -1) {
        throw new ApiError(404, '预订不存在');
      }
      removed = rows.splice(index, 1)[0];
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// 后台确认 / 拒绝预订
app.patch(
  '/api/reservations/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const status = String(body.status || '').trim();
    if (!RESERVATION_STATUSES.has(status)) {
      throw new ApiError(400, '预订状态不正确');
    }

    let updated = null;
    await mutateJson(DATA_FILES.reservations, (rows) => {
      const row = rows.find((item) => item.id === req.params.id);
      if (!row) {
        throw new ApiError(404, '预订不存在');
      }

      // 从「已拒绝」恢复为有效预订时，需要重新占用当日名额。
      const wasActive = row.status !== 'declined';
      const willBeActive = status !== 'declined';
      if (!wasActive && willBeActive) {
        assertCapacity(rows, {
          date: row.date,
          seatType: reservationSeatType(row),
          guests: Number(row.guests) || 0,
          ignoreId: row.id
        });
      }

      row.seatType = reservationSeatType(row);
      row.status = status;
      row.updatedAt = nowIso();
      if (status === 'confirmed') {
        row.confirmedAt = nowIso();
      }
      if (status === 'declined') {
        row.declinedAt = nowIso();
      }
      updated = row;
    });

    return sendSuccess(res, updated);
  })
);

// ---------------------------------------------------------------------------
// 订单 / 在线支付 API
// ---------------------------------------------------------------------------

app.post(
  '/api/orders',
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const customerName = requireText(body.customerName, '姓名', 50);
    const phone = requirePhone(body.phone);
    // 至尊会员在主界面所有功能开放、所有价格归零（服务端同样按 0 计价，避免仅前端显示为 0）。
    let supremeBuyer = false;
    try {
      const resolved = await findMemberForRequest(req);
      supremeBuyer = Boolean(resolved && resolved.member && resolved.member.supreme === true);
    } catch { supremeBuyer = false; }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new ApiError(400, '订单至少需要包含一道菜或一项活动');
    }
    if (body.items.length > 50) {
      throw new ApiError(400, '单个订单最多包含 50 道菜');
    }

    // 价格、名称和饮品规格均以服务端数据为准，防止前端篡改。
    const menu = await readJson(DATA_FILES.menu);
    const categories = await readJson(DATA_FILES.categories);
    const events = await readJson(DATA_FILES.events);
    const menuById = new Map(menu.map((dish) => [dish.id, dish]));
    const categoryById = new Map(categories.map((category) => [category.id, category]));
    const variants = new Map();

    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new ApiError(400, '订单菜品格式不正确');
      }

      if (rawItem.eventId) {
        const eventId = requireText(rawItem.eventId, '活动 ID', 60);
        if (eventId !== 'chefParty') {
          throw new ApiError(400, '该活动不支持在线购买');
        }
        const event = events.find((row) => row && row.id === eventId);
        if (!event || event.active !== true) {
          throw new ApiError(400, '该活动当前不可购买');
        }
        requireInteger(rawItem.quantity === undefined ? 1 : rawItem.quantity, '活动数量', 1, 1);
        const eventKey = `event::${eventId}`;
        if (variants.has(eventKey)) {
          throw new ApiError(400, '同一活动每个订单只能购买一次');
        }
        const sessionId = requireText(rawItem.sessionId, 'Party 场次', 20);
        variants.set(eventKey, { event, quantity: 1, isEvent: true, sessionId });
        continue;
      }

      const menuId = requireText(rawItem.menuId, '菜品 ID', 120);
      const quantity = requireInteger(rawItem.quantity, '菜品数量', 1, 99);
      const dish = menuById.get(menuId);
      if (!dish) {
        throw new ApiError(400, `菜品不存在或已下架：${menuId}`);
      }
      if (isPricePendingDish(dish) && !supremeBuyer) {
        throw new ApiError(
          400,
          `「${dish.name_zh || dish.name_en || '该菜品'}」为时价菜品，价格尚未设置，暂不可下单`
        );
      }

      const category = categoryById.get(dish.category);
      const options = category && category.isDrink
        ? normalizeDrinkOptions(rawItem.options)
        : null;
      // 价格区间菜品：按顾客选择的档位计价。
      const tier = resolveDishTier(dish, rawItem.tierId ? String(rawItem.tierId) : '');
      // 主厨的小心情：顾客自己输入价格；未传时沿用最低价，兼容旧客户端。
      const isChefMood = isChefMoodItem({ menuId: dish.id, name: dish.name_zh, name_en: dish.name_en });
      let customPrice = null;
      if (isChefMood) {
        if (supremeBuyer) customPrice = 0;
        else {
          const rawPrice = rawItem.customPrice;
          customPrice = rawPrice === undefined || rawPrice === null || rawPrice === ''
            ? roundMoney(dish.price)
            : normalizeChefCustomPrice(rawPrice, dish);
        }
      }
      const optionKey = options
        ? `${options.temperature}|${options.ice}|${options.sugar}`
        : '';
      const variantKey = `${menuId}::${tier ? tier.id : ''}::${optionKey}::${customPrice === null ? '' : `p:${customPrice}`}`;
      const existing = variants.get(variantKey);

      if (existing) {
        const nextQuantity = existing.quantity + quantity;
        if (nextQuantity > 99) {
          throw new ApiError(400, '同一规格最多购买 99 份');
        }
        existing.quantity = nextQuantity;
      } else {
        variants.set(variantKey, { dish, options, tier, quantity, customPrice });
      }
    }

    const eventPurchase = [...variants.values()].find((variant) => variant.isEvent);
    let eventBuyerPhone = null;
    let eventSession = null;
    if (eventPurchase) {
      const { member } = await findMemberForRequest(req);
      eventBuyerPhone = normalizeMemberPhone(member.phone);
      const orderPhone = tryNormalizeMemberPhone(phone);
      if (!orderPhone || orderPhone !== eventBuyerPhone) {
        throw new ApiError(403, '活动订单需使用已登录会员的手机号下单');
      }
      if (!canBuyChefParty(member)) {
        throw new ApiError(403, PARTY_TIER_REQUIRED_MESSAGE);
      }
      const existingOrders = await readJson(DATA_FILES.orders);
      const sessions = upcomingPartySessions(eventPurchase.event, existingOrders);
      eventSession = sessions.find((session) => session.id === eventPurchase.sessionId) || null;
      if (!eventSession) throw new ApiError(400, '该 Party 场次已结束或不存在');
      const sessionMonth = eventSession.id.slice(0, 7);
      const existingParty = existingOrders.find((order) => order
        && orderHasEventId(order, 'chefParty')
        && tryNormalizeMemberPhone(order.phone) === eventBuyerPhone
        && Array.isArray(order.items)
        && order.items.some((line) => line && line.eventId === 'chefParty'
          && String(line.sessionId || '').slice(0, 7) === sessionMonth));
      if (existingParty) {
        throw new ApiError(409, existingParty.status === 'paid'
          ? '本月已购买过主厨的 Party，每人每月限购 1 次'
          : '您本月已有一笔待支付的主厨 Party 订单，请先完成支付');
      }
      if (eventSession.remaining <= 0) {
        throw new ApiError(409, '本场主厨 Party 已约满，请选择其他场次');
      }
    }

    const items = [];
    let total = 0;

    for (const variant of variants.values()) {
      if (variant.isEvent) {
        const event = variant.event;
        const session = eventSession;
        const price = supremeBuyer ? 0 : roundMoney(Number(event.price) || 0);
        total = roundMoney(total + price);
        items.push({
          eventId: event.id,
          menuId: `event:${event.id}`,
          sessionId: session.id,
          sessionDate: session.date,
          sessionLabel_zh: session.label_zh,
          sessionLabel_en: session.label_en,
          name: `${event.title_zh} · ${session.label_zh}`,
          name_zh: `${event.title_zh} · ${session.label_zh}`,
          name_en: `${event.title_en} · ${session.label_en}`,
          price,
          quantity: 1,
          subtotal: price,
          options: null,
          tier: null,
          isEvent: true
        });
        continue;
      }

      const { dish, options, tier, quantity, customPrice } = variant;
      const price = supremeBuyer ? 0 : roundMoney(customPrice !== null ? customPrice : (tier ? tier.price : dish.price));
      const subtotal = roundMoney(price * quantity);
      total = roundMoney(total + subtotal);
      items.push({
        menuId: dish.id,
        // name 字段用于兼容需求中的订单结构，同时保留双语菜名供后台展示。
        name: dish.name_zh,
        name_zh: dish.name_zh,
        name_en: dish.name_en,
        price,
        quantity,
        subtotal,
        options,
        customPrice: customPrice !== null ? customPrice : undefined,
        tier: tier
          ? { id: tier.id, label_zh: tier.label_zh, label_en: tier.label_en }
          : null
      });
    }

    const order = {
      id: randomId('order'),
      orderNo: '',
      customerName,
      phone,
      items,
      total,
      status: 'pending',
      paymentProvider: 'online',
      createdAt: nowIso(),
      paidAt: null,
      orderDate: todayLocal(),
      paidDate: null
    };

    await mutateJson(DATA_FILES.orders, (orders) => {
      if (eventPurchase && eventBuyerPhone && eventSession) {
        const sessions = upcomingPartySessions(eventPurchase.event, orders);
        const session = sessions.find((row) => row.id === eventSession.id);
        if (!session) throw new ApiError(409, '该 Party 场次已结束或不可预约');
        const sessionMonth = session.id.slice(0, 7);
        const conflict = orders.find((row) => row
          && orderHasEventId(row, 'chefParty')
          && tryNormalizeMemberPhone(row.phone) === eventBuyerPhone
          && Array.isArray(row.items)
          && row.items.some((line) => line && line.eventId === 'chefParty'
            && String(line.sessionId || '').slice(0, 7) === sessionMonth));
        if (conflict) {
          throw new ApiError(409, conflict.status === 'paid'
            ? '本月已购买过主厨的 Party，每人每月限购 1 次'
            : '您本月已有一笔待支付的主厨 Party 订单，请先完成支付');
        }
        if (session.remaining <= 0) throw new ApiError(409, '本场主厨 Party 已约满，请选择其他场次');
      }
      // 生成可读且唯一的订单号，如 FY20261203-8A3F。
      const datePart = todayLocal().replace(/-/g, '');
      let orderNo;
      do {
        orderNo = `FY${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      } while (orders.some((row) => row.orderNo === orderNo));
      order.orderNo = orderNo;
      orders.push(order);
    });

    return sendSuccess(res, order, 201);
  })
);

app.get(
  '/api/orders',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const orders = await readJson(DATA_FILES.orders);
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    if (date && !isValidDateString(date)) {
      throw new ApiError(400, '查询日期格式不正确，应为 YYYY-MM-DD');
    }
    const filtered = date
      ? orders.filter((order) => orderDateOf(order) === date)
      : orders;
    return sendSuccess(res, newestFirst(filtered).map(serializeOrder));
  })
);

app.post(
  '/api/orders/:id/pay',
  asyncRoute(async (req, res) => {
    let paidOrder = null;
    await mutateJson(DATA_FILES.orders, (orders) => {
      const order = orders.find((row) => row.id === req.params.id);
      if (!order) {
        throw new ApiError(404, '订单不存在');
      }

      // 幂等处理：已支付订单重复调用仍返回成功，避免重复扣款提示。
      if (order.status === 'paid') {
        paidOrder = order;
        return;
      }
      if (order.status !== 'pending') {
        throw new ApiError(400, '当前订单状态不可支付');
      }

      order.status = 'paid';
      order.paidAt = nowIso();
      order.paidDate = todayLocal();
      order.paymentProvider = 'online';
      paidOrder = order;
    });

    // 会员累计消费按订单号幂等入账；支付接口重复调用不会重复累计。
    try {
      await creditOrderToMembership(paidOrder);
    } catch (error) {
      console.error('[membership accrual error]', error);
    }

    return sendSuccess(res, paidOrder);
  })
);

app.delete(
  '/api/orders/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.orders, (orders) => {
      const index = orders.findIndex((row) => row.id === req.params.id);
      if (index === -1) {
        throw new ApiError(404, '订单不存在');
      }
      removed = orders.splice(index, 1)[0];
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// 后台标记订单是否已出餐
app.patch(
  '/api/orders/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const served = body.served;
    if (typeof served !== 'boolean') {
      throw new ApiError(400, '出餐状态不正确');
    }

    let updated = null;
    await mutateJson(DATA_FILES.orders, (orders) => {
      const order = orders.find((row) => row.id === req.params.id);
      if (!order) {
        throw new ApiError(404, '订单不存在');
      }
      order.served = served;
      order.servedAt = served ? nowIso() : null;
      order.updatedAt = nowIso();
      updated = order;
    });

    return sendSuccess(res, updated);
  })
);

// ---------------------------------------------------------------------------
// 主厨的小心情 · 顾客定制单（忌口 / 想吃什么）与后台留言
// ---------------------------------------------------------------------------

/** 读取并校验可用于定制页面的订单。 */
function findChefCallOrder(orders, orderId) {
  const order = orders.find((row) => row && row.id === orderId);
  if (!order) throw new ApiError(404, '订单不存在或链接已失效');
  if (order.status !== 'paid') {
    throw new ApiError(400, '订单尚未支付，支付成功后再与主厨确认');
  }
  if (!orderHasChefMood(order)) {
    throw new ApiError(400, '该订单不包含「主厨的小心情」');
  }
  return order;
}

app.get(
  '/api/chef-call/:orderId',
  asyncRoute(async (req, res) => {
    const orders = await readJson(DATA_FILES.orders);
    const order = findChefCallOrder(orders, req.params.orderId);
    const requests = await readJson(DATA_FILES.chefRequests);
    const request = requests.find((row) => row && row.orderId === order.id) || null;
    return sendSuccess(res, {
      order: serializeChefCallOrder(order),
      request
    });
  })
);

app.post(
  '/api/chef-call/:orderId',
  asyncRoute(async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {};
    const avoid = normalizeChefChoices(body.avoid, '忌口选项');
    const wishes = normalizeChefChoices(body.wishes, '想吃选项');
    const avoidNote = optionalText(body.avoidNote, '其他忌口或过敏原', 500);
    const wishNote = optionalText(body.wishNote, '想吃的菜', 500);

    if (!avoid.length && !wishes.length && !avoidNote && !wishNote) {
      throw new ApiError(400, '请至少告诉我们一项忌口或想吃的菜');
    }

    const orders = await readJson(DATA_FILES.orders);
    const order = findChefCallOrder(orders, req.params.orderId);
    const contactRaw = typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '';
    const contactPhone = contactRaw ? requirePhone(contactRaw) : order.phone;

    let saved = null;
    await mutateJson(DATA_FILES.chefRequests, (rows) => {
      const index = rows.findIndex((row) => row && row.orderId === order.id);
      const now = nowIso();
      const base = index >= 0 ? rows[index] : { id: randomId('chefreq'), submittedAt: now };
      saved = {
        ...base,
        orderId: order.id,
        orderNo: order.orderNo,
        customerName: order.customerName,
        phone: order.phone,
        contactPhone,
        orderTotal: order.total,
        orderPaidAt: order.paidAt || null,
        avoid,
        wishes,
        avoidNote,
        wishNote,
        submittedAt: base.submittedAt || now,
        updatedAt: now,
        handled: false,
        handledAt: null
      };
      if (index >= 0) rows[index] = saved;
      else rows.push(saved);
    });

    return sendSuccess(res, saved, 201);
  })
);

app.get(
  '/api/chef-requests',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rows = await readJson(DATA_FILES.chefRequests);
    const sorted = rows.slice().sort((a, b) => {
      const handledDiff = Number(Boolean(a && a.handled)) - Number(Boolean(b && b.handled));
      if (handledDiff !== 0) return handledDiff;
      return String((b && (b.updatedAt || b.submittedAt)) || '')
        .localeCompare(String((a && (a.updatedAt || a.submittedAt)) || ''));
    });
    return sendSuccess(res, sorted);
  })
);

app.patch(
  '/api/chef-requests/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    if (typeof body.handled !== 'boolean') {
      throw new ApiError(400, '处理状态不正确');
    }
    let updated = null;
    await mutateJson(DATA_FILES.chefRequests, (rows) => {
      const row = rows.find((item) => item && item.id === req.params.id);
      if (!row) throw new ApiError(404, '主厨留言不存在');
      row.handled = body.handled;
      row.handledAt = body.handled ? nowIso() : null;
      row.updatedAt = nowIso();
      updated = row;
    });
    return sendSuccess(res, updated);
  })
);

app.delete(
  '/api/chef-requests/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.chefRequests, (rows) => {
      const index = rows.findIndex((item) => item && item.id === req.params.id);
      if (index === -1) throw new ApiError(404, '主厨留言不存在');
      removed = rows.splice(index, 1)[0];
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// ---------------------------------------------------------------------------
// 营业流水与每日记录：按营业日期查询、保存日结快照
// ---------------------------------------------------------------------------

const PROFIT_RATE = 0.4;

/** 汇总某个营业日已支付订单的流水（按支付时间所在营业日统计）。 */
function buildLedgerForDate(orders, date) {
  const transactions = orders
    .filter((order) => order && order.status === 'paid' && paidDateOf(order) === date)
    .sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')))
    .map((order) => {
      const amount = roundMoney(order.total);
      return {
        id: order.id,
        orderNo: order.orderNo,
        customerName: order.customerName,
        paidAt: order.paidAt,
        paidDate: date,
        served: order.served === true,
        amount,
        profit: roundMoney(amount * PROFIT_RATE)
      };
    });

  const revenue = roundMoney(transactions.reduce((sum, item) => sum + item.amount, 0));
  return {
    date,
    revenue,
    profit: roundMoney(revenue * PROFIT_RATE),
    orderCount: transactions.length,
    profitRate: PROFIT_RATE,
    transactions
  };
}

/**
 * 某个营业日的实时数据：
 * - orders：当天下单的点餐记录（含待支付）；
 * - ledger：当天支付的流水（只统计已支付）。
 */
function buildLiveDailyRecord(orders, date) {
  const dayOrders = newestFirst(
    orders.filter((order) => order && orderDateOf(order) === date)
  ).map(serializeOrder);
  const ledger = buildLedgerForDate(orders, date);
  return {
    date,
    orderCount: dayOrders.length,
    paidOrderCount: ledger.orderCount,
    orders: dayOrders,
    ledger
  };
}

function findDailyRecord(rows, date) {
  return (rows || []).find((row) => row && row.date === date) || null;
}

// 兼容旧接口：/api/wallet 支持 ?date=YYYY-MM-DD，默认今天；返回实时计算的流水。
app.get(
  '/api/wallet',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const orders = await readJson(DATA_FILES.orders);
    const requestedDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    if (requestedDate && !isValidDateString(requestedDate)) {
      throw new ApiError(400, '查询日期格式不正确，应为 YYYY-MM-DD');
    }
    const date = requestedDate || todayLocal();
    return sendSuccess(res, buildLedgerForDate(orders, date));
  })
);

// 已保存的日结记录列表（按日期倒序）。
app.get(
  '/api/daily-records',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rows = await readJson(DATA_FILES.dailyRecords);
    const list = rows
      .filter((row) => row && isValidDateString(row.date))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map((row) => ({
        date: row.date,
        savedAt: row.savedAt || null,
        orderCount: Number(row.orderCount) || 0,
        paidOrderCount: Number(row.paidOrderCount) || (row.ledger && Number(row.ledger.orderCount)) || 0,
        revenue: roundMoney(row.ledger && row.ledger.revenue),
        profit: roundMoney(row.ledger && row.ledger.profit)
      }));
    return sendSuccess(res, list);
  })
);

// 查询某个营业日：既返回实时数据，也返回已保存的日结快照（如果保存过）。
app.get(
  '/api/daily-records/:date',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const date = req.params.date;
    if (!isValidDateString(date)) {
      throw new ApiError(400, '查询日期格式不正确，应为 YYYY-MM-DD');
    }
    const orders = await readJson(DATA_FILES.orders);
    const records = await readJson(DATA_FILES.dailyRecords);
    return sendSuccess(res, {
      date,
      live: buildLiveDailyRecord(orders, date),
      saved: findDailyRecord(records, date)
    });
  })
);

// 保存 / 更新某个营业日的日结记录（点餐记录 + 流水快照）。
app.post(
  '/api/daily-records',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    if (!isValidDateString(date)) {
      throw new ApiError(400, '请选择要保存的营业日期');
    }
    if (date > todayLocal()) {
      throw new ApiError(400, '不能保存未来日期的营业记录');
    }

    const orders = await readJson(DATA_FILES.orders);
    const live = buildLiveDailyRecord(orders, date);
    if (!live.orderCount && !live.ledger.orderCount) {
      throw new ApiError(400, '当日暂无可保存的点餐记录或流水');
    }

    const record = {
      date,
      savedAt: nowIso(),
      ...live
    };

    await mutateJson(DATA_FILES.dailyRecords, (rows) => {
      const index = rows.findIndex((row) => row && row.date === date);
      if (index >= 0) rows[index] = record;
      else rows.push(record);
      rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    });

    return sendSuccess(res, record);
  })
);

// ---------------------------------------------------------------------------
// 会员体系：手机号登录、消费累计、等级与权益、后台管理
// ---------------------------------------------------------------------------

const MEMBER_TIERS = [
  { id: 'starter', threshold: 0, name_zh: '随享会员', name_en: 'Easy Member', icon: '🌿', hidden: false, perks: [] },
  {
    id: 'taster', threshold: 10000, name_zh: '知味会员', name_en: 'Taster Member', icon: '🍃', hidden: false,
    perks: [
      { id: 'birthday95', name_zh: '生日当天用餐 95 折', name_en: '5% off dining on your birthday' },
      { id: 'diningDrink', name_zh: '用餐赠送饮品', name_en: 'A complimentary drink with your meal' }
    ]
  },
  {
    id: 'gold', threshold: 50000, name_zh: '金宴会员', name_en: 'Golden Table', icon: '✨', hidden: false,
    perks: [
      { id: 'regular90', name_zh: '平时用餐 9 折', name_en: '10% off regular dining' }
    ]
  },
  {
    id: 'chef', threshold: 100000, name_zh: '主厨挚友', name_en: "Chef's Circle", icon: '👨‍🍳', hidden: false,
    perks: [
      { id: 'chefPartyReservation', name_zh: '可预约主厨每月精选 Party', name_en: "Reserve the chef's monthly featured Party" },
      { id: 'dining85', name_zh: '用餐 85 折', name_en: '15% off dining' }
    ]
  },
  {
    id: 'legend', threshold: 500000, name_zh: '至臻典藏', name_en: 'Legacy Circle', icon: '👑', hidden: false,
    perks: [
      { id: 'ceoLunch', name_zh: '开通参与米总的午餐的拍卖资格', name_en: 'Unlocks eligibility to join Mr. Mi’s lunch auction' }
    ]
  },
  {
    id: 'innercircle', threshold: 1000000, name_zh: '藏境会员', name_en: 'Inner Circle', icon: '🕊️', hidden: true,
    perks: [
      { id: 'annualChefParty', name_zh: '一年免费赠送 3 次主厨 Party', name_en: '3 Chef Parties free every year' },
      { id: 'founderTea', name_zh: '与创始人刘总的一次下午茶（仅限一次）', name_en: 'One afternoon tea with founder Mr. Liu (once only)' }
    ]
  },
  {
    id: 'infinite', threshold: 0, name_zh: '无限', name_en: 'Infinite', icon: '∞', hidden: false, special: true,
    perks: [
      { id: 'infiniteEvents', name_zh: '主厨的 Party 与米总的午餐 ¥0 专享', name_en: "Chef's Party and Lunch with Mr. Mi at ¥0" },
      { id: 'infiniteCard', name_zh: '九龙鎏金至尊卡 · 唯一会籍', name_en: 'Celestial Dragon Gold Card · one-of-one membership' }
    ]
  }
];

const MEMBER_BENEFITS = [
  {
    id: 'chef',
    threshold: 100000,
    contact: 'demo_chef_contact',
    hidden: false,
    kind: 'contact',
    name_zh: '主厨私人联系方式',
    name_en: "Chef's private contact",
    short_zh: '主厨联系方式',
    short_en: "Chef's contact"
  },
  {
    id: 'milkTeaCeo',
    threshold: 500000,
    contact: 'demo_ceo_contact',
    hidden: false,
    kind: 'contact',
    name_zh: '洋洋奶茶店 CEO 联系方式',
    name_en: 'Yangyang Milk Tea CEO contact',
    short_zh: '洋洋奶茶店 CEO 联系方式',
    short_en: 'Yangyang Milk Tea CEO contact'
  },
  {
    id: 'hiddenAnnual',
    threshold: 1000000,
    contact: null,
    hidden: true,
    kind: 'annualGift',
    name_zh: '每年 3 次主厨的 Party',
    name_en: '3 Chef’s Parties each year',
    short_zh: '主厨的 Party · 每年 3 次',
    short_en: 'Chef’s Party · 3 a year',
    description_zh: '藏境会员专属礼遇：一年内免费赠送 3 次主厨的 Party，可从每月 5 号、15 号、25 号的晚宴场次中择期赴约。',
    description_en: 'An Inner Circle privilege: three Chef’s Parties each year, free of charge, on the 5th, 15th or 25th evening of each month.'
  },
  {
    id: 'founderTea',
    threshold: 1000000,
    contact: null,
    hidden: true,
    kind: 'onceGift',
    name_zh: '与创始人刘总的一次下午茶',
    name_en: 'An afternoon tea with founder Mr. Liu',
    short_zh: '创始人刘总的下午茶 · 仅限一次',
    short_en: 'Afternoon tea with founder Mr. Liu · once only',
    description_zh: '藏境会员专属礼遇：与悠然融合菜馆创始人刘总进行一次愉快的下午茶，仅限一次。',
    description_en: 'An Inner Circle privilege: enjoy one relaxing afternoon tea with Mr. Liu, founder of Youran Fusion Cuisine — once only.'
  }
];

const MEMBER_DEFAULT_NAME = '悠然会员';

function normalizeMemberPhone(value) {
  let digits = String(value == null ? '' : value).trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+86')) digits = digits.slice(3);
  else if (digits.startsWith('0086')) digits = digits.slice(4);
  else if (digits.startsWith('86') && digits.length === 13) digits = digits.slice(2);
  if (!/^1[3-9]\d{9}$/.test(digits)) {
    throw new ApiError(400, '请输入正确的 11 位手机号');
  }
  return digits;
}

function tryNormalizeMemberPhone(value) {
  try {
    return normalizeMemberPhone(value);
  } catch (error) {
    return null;
  }
}

function normalizeMemberSpend(value, fieldName = '累计消费') {
  if (value === null || value === undefined || String(value).trim() === '') {
    throw new ApiError(400, `${fieldName}不能为空`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1000000000000) {
    throw new ApiError(400, `${fieldName}必须是不小于 0 的数字`);
  }
  return roundMoney(number);
}

function roundMemberSpend(value) {
  return roundMoney(Math.max(0, Number(value) || 0));
}

function memberTierForSpend(spend) {
  const amount = roundMemberSpend(spend);
  let current = MEMBER_TIERS[0];
  for (const tier of MEMBER_TIERS) {
    if (tier.special) continue;
    if (amount >= tier.threshold) current = tier;
  }
  return current;
}

function unlockedMemberBenefitIds(spend) {
  const amount = roundMemberSpend(spend);
  return MEMBER_BENEFITS.filter((benefit) => amount >= benefit.threshold).map((benefit) => benefit.id);
}

function createMemberRecord(phone, { name = MEMBER_DEFAULT_NAME, notes = '', source = 'login', totalSpend = 0 } = {}) {
  const now = nowIso();
  return {
    phone,
    name: name || MEMBER_DEFAULT_NAME,
    total_spend: roundMemberSpend(totalSpend),
    notes: notes || '',
    source,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
    lastOrderAt: null,
    notifiedBenefits: [],
    sessionHashes: [],
    appliedOrderIds: []
  };
}

function hashMemberToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function memberTierPayload(tier) {
  return {
    id: tier.id,
    icon: tier.icon,
    name_zh: tier.name_zh,
    name_en: tier.name_en,
    threshold: tier.threshold,
    hidden: Boolean(tier.hidden),
    special: Boolean(tier.special),
    perks: Array.isArray(tier.perks)
      ? tier.perks.map((perk) => ({ id: perk.id, name_zh: perk.name_zh, name_en: perk.name_en }))
      : []
  };
}

function serializeSupremeMember(member) {
  const infiniteTier = MEMBER_TIERS.find((tier) => tier.id === 'infinite');
  const infinitePerks = infiniteTier && Array.isArray(infiniteTier.perks)
    ? infiniteTier.perks.map((perk) => ({ id: perk.id, name_zh: perk.name_zh, name_en: perk.name_en }))
    : [];
  const allBenefits = MEMBER_BENEFITS.map((benefit) => ({
    id: benefit.id, threshold: 0, kind: benefit.kind || 'contact', hidden: false,
    name_zh: benefit.name_zh, name_en: benefit.name_en, short_zh: benefit.short_zh, short_en: benefit.short_en,
    description_zh: benefit.description_zh || null, description_en: benefit.description_en || null,
    unlocked: true, contact: benefit.contact
  }));
  return {
    phone: member.phone,
    name: member.name || SUPREME_DISPLAY_NAME,
    total_spend: 99999999,
    notes: '无限会员（唯一会籍）',
    source: 'supreme',
    supreme: true,
    supreme_level: { name_zh: '无限', name_en: 'Infinite', icon: '∞' },
    supreme_card: { name_zh: '天御·九龙鎏金至尊卡', name_en: 'Celestial Sovereign Card', unlimited: true },
    tier: { id: 'infinite', icon: '∞', name_zh: '无限', name_en: 'Infinite', threshold: 0, hidden: false, special: true, perks: infinitePerks },
    next_tier: null,
    progress: { target: 99999999, percent: 100, remaining: 0 },
    benefits: allBenefits,
    pending_benefits: [],
    created_at: member.createdAt || null,
    updated_at: member.updatedAt || null,
    last_login_at: member.lastLoginAt || null,
    last_order_at: member.lastOrderAt || null
  };
}

function serializeMember(member) {
  if (member && member.supreme === true) return serializeSupremeMember(member);
  const spend = roundMemberSpend(member && member.total_spend);
  const tier = memberTierForSpend(spend);
    const progressionTiers = MEMBER_TIERS.filter((item) => !item.special);
    const tierIndex = progressionTiers.findIndex((item) => item.id === tier.id);
    const nextTier = progressionTiers[tierIndex + 1] || null;
  const notified = member && Array.isArray(member.notifiedBenefits) ? member.notifiedBenefits : [];
  const benefits = MEMBER_BENEFITS.filter((benefit) => !benefit.hidden || spend >= benefit.threshold).map((benefit) => {
    const unlocked = spend >= benefit.threshold;
    return {
      id: benefit.id,
      threshold: benefit.threshold,
      kind: benefit.kind || 'contact',
      hidden: Boolean(benefit.hidden),
      name_zh: benefit.name_zh,
      name_en: benefit.name_en,
      short_zh: benefit.short_zh,
      short_en: benefit.short_en,
      description_zh: benefit.description_zh || null,
      description_en: benefit.description_en || null,
      unlocked,
      // 联系方式只在达标后下发，未解锁的会员拿不到明文。
      contact: unlocked ? benefit.contact : null
    };
  });
  const progressPercent = nextTier
    ? Math.max(0, Math.min(100, Math.round(((spend - tier.threshold) / (nextTier.threshold - tier.threshold)) * 100)))
    : 100;

  return {
    phone: member.phone,
    name: member.name || MEMBER_DEFAULT_NAME,
    total_spend: spend,
    notes: member.notes || '',
    source: member.source || 'login',
    tier: memberTierPayload(tier),
    // 隐藏档未解锁前只给出“隐藏礼遇”占位，不公布名称、权益和门槛数字。
    next_tier: nextTier
      ? (nextTier.hidden
          ? { id: 'hidden-tier', icon: '✦', name_zh: '隐藏礼遇', name_en: 'Hidden privilege', threshold: null, hidden: true, perks: [] }
          : memberTierPayload(nextTier))
      : null,
    progress: {
      target: nextTier ? nextTier.threshold : spend,
      percent: progressPercent,
      remaining: nextTier ? roundMoney(Math.max(0, nextTier.threshold - spend)) : 0
    },
    benefits,
    pending_benefits: MEMBER_BENEFITS
      .filter((benefit) => spend >= benefit.threshold && !notified.includes(benefit.id))
      .map((benefit) => benefit.id),
    created_at: member.createdAt || null,
    updated_at: member.updatedAt || null,
    last_login_at: member.lastLoginAt || null,
    last_order_at: member.lastOrderAt || null
  };
}

function memberTokenFromRequest(req) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

async function findMemberForRequest(req) {
  const token = memberTokenFromRequest(req);
  if (!token) throw new ApiError(401, '请先用手机号登录会员');
  const hash = hashMemberToken(token);
  const members = await readJson(DATA_FILES.members);
  const member = members.find((row) => Array.isArray(row.sessionHashes) && row.sessionHashes.includes(hash));
  if (!member) throw new ApiError(401, '会员登录已失效，请重新登录');
  return { tokenHash: hash, member };
}

async function paidOrdersForMember(phone) {
  const orders = await readJson(DATA_FILES.orders);
  const relevant = orders.filter((order) => order && order.status === 'paid' && tryNormalizeMemberPhone(order.phone) === phone);
  return {
    total: roundMoney(relevant.reduce((sum, order) => sum + (Number(order.total) || 0), 0)),
    orderIds: relevant.map((order) => String(order.id || '')).filter(Boolean)
  };
}

async function creditOrderToMembership(order) {
  if (!order || order.status !== 'paid') return;
  const phone = tryNormalizeMemberPhone(order.phone);
  const orderId = String(order.id || '');
  if (!phone || !orderId) return;

  await mutateJson(DATA_FILES.members, (members) => {
    let member = members.find((row) => row.phone === phone);
    if (!member) {
      member = createMemberRecord(phone, {
        name: order.customerName || MEMBER_DEFAULT_NAME,
        source: 'order',
        totalSpend: 0
      });
      members.push(member);
    }
    member.appliedOrderIds = Array.isArray(member.appliedOrderIds) ? member.appliedOrderIds : [];
    if (member.appliedOrderIds.includes(orderId)) return;

    const before = unlockedMemberBenefitIds(member.total_spend);
    member.total_spend = roundMoney((Number(member.total_spend) || 0) + (Number(order.total) || 0));
    const after = unlockedMemberBenefitIds(member.total_spend);
    const newlyUnlocked = after.filter((id) => !before.includes(id));
    member.notifiedBenefits = Array.isArray(member.notifiedBenefits) ? member.notifiedBenefits : [];
    member.notifiedBenefits = member.notifiedBenefits.filter((id) => !newlyUnlocked.includes(id));
    member.appliedOrderIds.push(orderId);
    if (member.appliedOrderIds.length > 5000) member.appliedOrderIds = member.appliedOrderIds.slice(-5000);
    member.lastOrderAt = nowIso();
    member.updatedAt = nowIso();
    if (!member.name) member.name = order.customerName || MEMBER_DEFAULT_NAME;
  });
}

app.get(
  '/api/member/config',
  asyncRoute(async (req, res) => {
    return sendSuccess(res, {
      tiers: MEMBER_TIERS.map(memberTierPayload),
      // 配置接口不包含任何联系方式明文；隐藏档和隐藏礼遇不在公开配置中展示。
      benefits: MEMBER_BENEFITS.filter((benefit) => !benefit.hidden).map((benefit) => ({
        id: benefit.id, threshold: benefit.threshold,
        kind: benefit.kind || 'contact',
        name_zh: benefit.name_zh, name_en: benefit.name_en,
        short_zh: benefit.short_zh, short_en: benefit.short_en,
        description_zh: benefit.description_zh || null,
        description_en: benefit.description_en || null
      }))
    });
  })
);

app.post(
  '/api/member/login',
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const phone = normalizeMemberPhone(body.phone);
    const requestedName = optionalText(body.name, '称呼', 30);
    const past = await paidOrdersForMember(phone);
    const deletions = await readJson(DATA_FILES.memberDeletions);
    const wasDeleted = deletions.some((row) => row && row.phone === phone);
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashMemberToken(rawToken);
    let saved = null;

    await mutateJson(DATA_FILES.members, (members) => {
      let member = members.find((row) => row.phone === phone);
      if (!member) {
        // 后台删除过的会员重新登录属于重新入会：不再继承旧订单的历史累计，从 0 开始。
        member = createMemberRecord(phone, {
          name: requestedName || MEMBER_DEFAULT_NAME,
          source: 'login',
          totalSpend: wasDeleted ? 0 : past.total
        });
        member.appliedOrderIds = wasDeleted ? [] : [...past.orderIds];
        members.push(member);
      } else {
        member.sessionHashes = Array.isArray(member.sessionHashes) ? member.sessionHashes : [];
        member.notifiedBenefits = Array.isArray(member.notifiedBenefits) ? member.notifiedBenefits : [];
        member.appliedOrderIds = Array.isArray(member.appliedOrderIds) ? member.appliedOrderIds : [];
        if (requestedName) member.name = requestedName;
      }
      member.sessionHashes.push(tokenHash);
      if (member.sessionHashes.length > 10) member.sessionHashes = member.sessionHashes.slice(-10);
      member.lastLoginAt = nowIso();
      member.updatedAt = nowIso();
      saved = member;
    });

    return sendSuccess(res, { token: rawToken, member: serializeMember(saved) });
  })
);

// 至尊会员专用登录：主站通过识别手机号 13800000004 登录；对应唯一会籍「天御·至尊会员」与唯一储值卡「天御·九龙鎏金至尊卡」。
app.post(
  '/api/member/supreme-login',
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const requestedPhone = tryNormalizeMemberPhone(body.phone || '');
    if (requestedPhone !== SUPREME_MEMBER_PHONE) throw new ApiError(401, '至尊手机号不正确');
    const phone = SUPREME_MEMBER_PHONE;
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashMemberToken(rawToken);
    let saved = null;
    await mutateJson(DATA_FILES.members, (members) => {
      // 会员卡有且只有一份：固定同一条会籍记录，不因登录而重复创建。
      let member = members.find((row) => row && row.phone === phone);
      if (!member) {
        member = createMemberRecord(phone, { name: SUPREME_DISPLAY_NAME, source: 'supreme', totalSpend: 99999999 });
        members.push(member);
      }
      member.supreme = true;
      member.name = SUPREME_DISPLAY_NAME;
      member.source = 'supreme';
      member.total_spend = 99999999;
      member.notes = '无限会员（唯一会籍）';
      member.sessionHashes = Array.isArray(member.sessionHashes) ? member.sessionHashes : [];
      member.sessionHashes.push(tokenHash);
      if (member.sessionHashes.length > 10) member.sessionHashes = member.sessionHashes.slice(-10);
      member.lastLoginAt = nowIso();
      member.updatedAt = nowIso();
      saved = member;
    });
    return sendSuccess(res, { token: rawToken, member: serializeMember(saved), supreme: true });
  })
);

app.get(
  '/api/member/me',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    return sendSuccess(res, serializeMember(member));
  })
);

app.post(
  '/api/member/notifications/ack',
  asyncRoute(async (req, res) => {
    const { tokenHash } = await findMemberForRequest(req);
    const requested = Array.isArray((req.body || {}).benefits) ? req.body.benefits.map(String) : [];
    const validIds = requested.filter((id) => MEMBER_BENEFITS.some((benefit) => benefit.id === id));
    let updated = null;

    await mutateJson(DATA_FILES.members, (members) => {
      const member = members.find((row) => Array.isArray(row.sessionHashes) && row.sessionHashes.includes(tokenHash));
      if (!member) throw new ApiError(401, '会员登录已失效，请重新登录');
      const unlocked = unlockedMemberBenefitIds(member.total_spend);
      member.notifiedBenefits = Array.isArray(member.notifiedBenefits) ? member.notifiedBenefits : [];
      validIds.forEach((id) => {
        if (unlocked.includes(id) && !member.notifiedBenefits.includes(id)) member.notifiedBenefits.push(id);
      });
      member.updatedAt = nowIso();
      updated = member;
    });

    return sendSuccess(res, serializeMember(updated));
  })
);

app.post(
  '/api/member/logout',
  asyncRoute(async (req, res) => {
    const token = memberTokenFromRequest(req);
    if (token) {
      const hash = hashMemberToken(token);
      await mutateJson(DATA_FILES.members, (members) => {
        const member = members.find((row) => Array.isArray(row.sessionHashes) && row.sessionHashes.includes(hash));
        if (member) {
          member.sessionHashes = member.sessionHashes.filter((item) => item !== hash);
          member.updatedAt = nowIso();
        }
      });
    }
    return sendSuccess(res, { loggedOut: true });
  })
);

app.get(
  '/api/admin/members',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rawQuery = String(req.query.phone || '').trim();
    const digits = rawQuery.replace(/\D/g, '');
    let rows = await readJson(DATA_FILES.members);
    if (rawQuery) {
      if (!digits) rows = [];
      else if (digits.length === 11) rows = rows.filter((member) => member.phone === digits);
      else rows = rows.filter((member) => String(member.phone).includes(digits));
    }
    rows = rows.slice().sort((a, b) =>
      (Number(b.total_spend) || 0) - (Number(a.total_spend) || 0)
      || String(a.phone).localeCompare(String(b.phone))
    );
    return sendSuccess(res, rows.map(serializeMember));
  })
);

app.post(
  '/api/admin/members',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const phone = normalizeMemberPhone(body.phone);
    const name = optionalText(body.name, '称呼', 30) || MEMBER_DEFAULT_NAME;
    const notes = optionalText(body.notes, '后台备注', 500);
    const totalSpend = body.total_spend === undefined || body.total_spend === '' ? 0 : normalizeMemberSpend(body.total_spend);
    let created = null;

    await mutateJson(DATA_FILES.members, (members) => {
      if (members.some((member) => member.phone === phone)) {
        throw new ApiError(409, '该手机号已经是会员');
      }
      created = createMemberRecord(phone, { name, notes, source: 'admin', totalSpend });
      members.push(created);
    });

    return sendSuccess(res, serializeMember(created), 201);
  })
);

app.put(
  '/api/admin/members/:phone',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const oldPhone = normalizeMemberPhone(req.params.phone);
    const body = req.body || {};
    let updated = null;

    await mutateJson(DATA_FILES.members, (members) => {
      const index = members.findIndex((member) => member.phone === oldPhone);
      if (index === -1) throw new ApiError(404, '会员不存在');
      const member = members[index];
      let nextPhone = oldPhone;

      if (body.phone !== undefined && body.phone !== null && String(body.phone).trim() !== '') {
        nextPhone = normalizeMemberPhone(body.phone);
        if (nextPhone !== oldPhone && members.some((item, itemIndex) => itemIndex !== index && item.phone === nextPhone)) {
          throw new ApiError(409, '该手机号已是其他会员');
        }
      }

      const oldSpend = roundMemberSpend(member.total_spend);
      const newSpend = body.total_spend === undefined ? oldSpend : normalizeMemberSpend(body.total_spend);
      if (body.name !== undefined) member.name = optionalText(body.name, '称呼', 30) || MEMBER_DEFAULT_NAME;
      if (body.notes !== undefined) member.notes = optionalText(body.notes, '后台备注', 500);

      const before = unlockedMemberBenefitIds(oldSpend);
      const after = unlockedMemberBenefitIds(newSpend);
      const newlyUnlocked = after.filter((id) => !before.includes(id));
      member.notifiedBenefits = Array.isArray(member.notifiedBenefits) ? member.notifiedBenefits : [];
      member.notifiedBenefits = member.notifiedBenefits.filter((id) => !newlyUnlocked.includes(id));
      if (body.reset_notices === true) {
        member.notifiedBenefits = member.notifiedBenefits.filter((id) => !after.includes(id));
      }

      member.total_spend = newSpend;
      member.phone = nextPhone;
      member.source = member.source || 'admin';
      member.updatedAt = nowIso();
      members[index] = member;
      updated = member;
    });

    return sendSuccess(res, serializeMember(updated));
  })
);

app.delete(
  '/api/admin/members/:phone',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const phone = normalizeMemberPhone(req.params.phone);
    let removed = null;
    await mutateJson(DATA_FILES.members, (members) => {
      const index = members.findIndex((member) => member.phone === phone);
      if (index === -1) throw new ApiError(404, '会员不存在');
      removed = members.splice(index, 1)[0];
    });
    // 记录后台删除：该手机号再次登录属于重新入会，不能恢复被删除会员的历史累计。
    await mutateJson(DATA_FILES.memberDeletions, (rows) => {
      const index = rows.findIndex((row) => row && row.phone === phone);
      if (index !== -1) rows.splice(index, 1);
      rows.push({ phone, deletedAt: nowIso() });
    });
    return sendSuccess(res, { phone: removed.phone });
  })
);

// ---------------------------------------------------------------------------
// 会员私享活动：主厨 Party 购买（每月限购 1 次）与米总午餐预约（年度 4 次机会）
// ---------------------------------------------------------------------------

const EVENT_RESERVATION_STATUSES = new Set(['pending', 'contacted', 'completed', 'cancelled']);

const MI_LUNCH_SEASONS = [
  { id: 'spring', month: 3, label_zh: '春季场', label_en: 'Spring', title_zh: '春季场', title_en: 'Spring' },
  { id: 'summer', month: 6, label_zh: '夏季场', label_en: 'Summer', title_zh: '夏季场', title_en: 'Summer' },
  { id: 'autumn', month: 9, label_zh: '秋季场', label_en: 'Autumn', title_zh: '秋季场', title_en: 'Autumn' },
  { id: 'winter', month: 12, label_zh: '冬季场', label_en: 'Winter', title_zh: '冬季场', title_en: 'Winter' }
];

function orderHasEventId(order, eventId) {
  return Boolean(order && Array.isArray(order.items) && order.items.some((item) => item && item.eventId === eventId));
}

/** 未来最近的 4 个季节初场次：3月1日、6月1日、9月1日、12月1日晚上。 */
function upcomingMiLunchSessions() {
  const today = todayLocal();
  const baseYear = Number(today.slice(0, 4));
  const sessions = [];
  [baseYear, baseYear + 1].forEach((year) => {
    MI_LUNCH_SEASONS.forEach((season) => {
      const month = String(season.month).padStart(2, '0');
      const date = `${year}-${month}-01`;
      if (date < today) return;
      sessions.push({
        id: `${year}-${season.id}`,
        season: season.id,
        year,
        date,
        label_zh: `${year}年${season.label_zh} · ${season.month}月1日`,
        label_en: `${season.label_en} ${year} · ${month}/1`,
        schedule_zh: `${year}年${season.month}月1日晚上 · 餐厅水吧台 · 线下拍卖`,
        schedule_en: `Evening of ${month}/1/${year} · Restaurant water bar · Offline auction`
      });
    });
  });
  return sessions.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
}

const MI_LUNCH_REQUIRED_TIER = MEMBER_TIERS[4];
const MI_LUNCH_TIER_REQUIRED_MESSAGE = '米总的午餐线下拍卖仅限至臻典藏（第 5 级，累计消费满 ¥500,000）及以上会员预约';

function miLunchRequiredTierPayload() {
  return {
    id: MI_LUNCH_REQUIRED_TIER.id,
    name_zh: MI_LUNCH_REQUIRED_TIER.name_zh,
    name_en: MI_LUNCH_REQUIRED_TIER.name_en,
    threshold: MI_LUNCH_REQUIRED_TIER.threshold
  };
}

function canReserveMiLunch(member) {
  return roundMemberSpend(member && member.total_spend) >= Number(MI_LUNCH_REQUIRED_TIER.threshold);
}

function eventMonthKey(value) {
  const key = dateKeyInBusinessZone(value);
  return key ? key.slice(0, 7) : '';
}

function partySessionCapacity(event) {
  const value = Number(event && event.sessionCapacity);
  return Number.isInteger(value) && value >= 0 ? value : 5;
}

/** 未来最近的 3 场主厨 Party：每月 5、15、25 号晚上，每场最多 capacity 人。 */
function upcomingPartySessions(event, orders = []) {
  const today = todayLocal();
  const baseYear = Number(today.slice(0, 4));
  const baseMonth = Number(today.slice(5, 7));
  const capacity = partySessionCapacity(event);
  const dates = [];
  for (let offset = 0; offset < 3; offset += 1) {
    const first = new Date(Date.UTC(baseYear, baseMonth - 1 + offset, 1));
    const year = first.getUTCFullYear();
    const month = first.getUTCMonth() + 1;
    [5, 15, 25].forEach((day) => {
      const monthText = String(month).padStart(2, '0');
      const dayText = String(day).padStart(2, '0');
      const date = `${year}-${monthText}-${dayText}`;
      if (date >= today) dates.push({ year, month, day, date });
    });
  }
  const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return dates.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3).map((item) => {
    const used = (Array.isArray(orders) ? orders : []).filter((order) => order
      && Array.isArray(order.items)
      && order.items.some((line) => line && line.eventId === 'chefParty' && line.sessionId === item.date)).length;
    return {
      id: item.date,
      date: item.date,
      year: item.year,
      month: item.month,
      day: item.day,
      label_zh: `${item.year}年${item.month}月${item.day}日晚上`,
      label_en: `${monthNamesEn[item.month - 1]} ${item.day}, ${item.year}, evening`,
      schedule_zh: `${item.year}年${item.month}月${item.day}日晚上 · 餐厅水吧台`,
      schedule_en: `Evening of ${monthNamesEn[item.month - 1]} ${item.day}, ${item.year} · Restaurant water bar`,
      capacity,
      used,
      remaining: Math.max(0, capacity - used)
    };
  });
}

function serializeEventReservation(reservation) {
  return {
    id: reservation.id,
    phone: reservation.phone,
    name: reservation.name || MEMBER_DEFAULT_NAME,
    year: Number(reservation.year),
    sessionId: reservation.sessionId || '',
    season: reservation.season || '',
    sessionLabel_zh: reservation.sessionLabel_zh || '',
    sessionLabel_en: reservation.sessionLabel_en || '',
    sessionDate: reservation.sessionDate || '',
    status: reservation.status || 'pending',
    note: reservation.note || '',
    createdAt: reservation.createdAt || null,
    updatedAt: reservation.updatedAt || null
  };
}

function publicEventPayload(event, orders = []) {
  const base = {
    id: event.id,
    kind: event.kind,
    title_zh: event.title_zh,
    title_en: event.title_en,
    description_zh: event.description_zh || '',
    description_en: event.description_en || '',
    active: event.active === true
  };
  if (event.kind === 'party') {
    return {
      ...base,
      price: roundMoney(Number(event.price) || 0),
      perMemberPerMonth: 1,
      sessionCapacity: partySessionCapacity(event),
      sessions: upcomingPartySessions(event, orders)
    };
  }
  const activeReservations = Array.isArray(event.reservations) ? event.reservations.filter((row) => row && row.status !== 'cancelled') : [];
  const sessions = upcomingMiLunchSessions().map((session) => ({
    ...session,
    reservedCount: activeReservations.filter((row) => row.sessionId === session.id).length
  }));
  return {
    ...base,
    annualQuota: 4,
    sessions,
    requiredTier: miLunchRequiredTierPayload(),
    schedule_zh: event.schedule_zh || '四时之初（3月1日 / 6月1日 / 9月1日 / 12月1日）晚上 · 餐厅水吧台 · 线下拍卖',
    schedule_en: event.schedule_en || 'Beginning of each season (Mar 1 / Jun 1 / Sep 1 / Dec 1), evening · Restaurant water bar · Offline auction'
  };
}

app.get(
  '/api/events',
  asyncRoute(async (req, res) => {
    const [events, orders] = await Promise.all([readJson(DATA_FILES.events), readJson(DATA_FILES.orders)]);
    return sendSuccess(res, events
      .filter((event) => event && (event.id === 'chefParty' || event.id === 'miLunch'))
      .map((event) => publicEventPayload(event, orders)));
  })
);

const PARTY_REQUIRED_TIER = MEMBER_TIERS[3];
const PARTY_TIER_REQUIRED_MESSAGE = '主厨的 Party 仅限主厨挚友（第 4 级）及以上会员预约购买';

function canBuyChefParty(member) {
  return roundMemberSpend(member && member.total_spend) >= Number(PARTY_REQUIRED_TIER.threshold);
}

app.get(
  '/api/events/chef-party/eligibility',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    const events = await readJson(DATA_FILES.events);
    const event = events.find((row) => row && row.id === 'chefParty');
    const price = roundMoney(Number(event && event.price) || 0);
    const orders = await readJson(DATA_FILES.orders);
    const sessions = event ? upcomingPartySessions(event, orders) : [];
    if (!event || event.active !== true) {
      return sendSuccess(res, { eligible: false, reason: 'inactive', price, sessions });
    }
    const requestedSessionId = String(req.query.sessionId || '').trim();
    const session = sessions.find((item) => item.id === requestedSessionId);
    if (!session) {
      return sendSuccess(res, {
        eligible: false, reason: 'session_unavailable', price, sessions,
        message: '该场次已结束或不可预约，请选择其他场次'
      });
    }
    const sessionMonth = session.id.slice(0, 7);
    const memberOrders = orders.filter((order) => order
      && tryNormalizeMemberPhone(order.phone) === member.phone
      && Array.isArray(order.items)
      && order.items.some((line) => line && line.eventId === 'chefParty'
        && String(line.sessionId || '').slice(0, 7) === sessionMonth));
    const base = { price, sessionId: session.id, session, sessions, limit: 1 };
    const paidOrder = memberOrders.find((order) => order.status === 'paid');
    if (paidOrder) {
      return sendSuccess(res, {
        ...base, eligible: false, reason: 'limit_reached',
        orderId: paidOrder.id, orderNo: paidOrder.orderNo,
        message: '您本月已购买过主厨的 Party，每人每月限购 1 次'
      });
    }
    const pendingOrder = memberOrders.find((order) => order.status === 'pending');
    if (pendingOrder) {
      return sendSuccess(res, {
        ...base, eligible: false, reason: 'pending_order',
        orderId: pendingOrder.id, orderNo: pendingOrder.orderNo,
        order: serializeOrder(pendingOrder),
        message: '您本月已有一笔待支付的主厨 Party 订单，请先完成支付'
      });
    }
    if (!canBuyChefParty(member)) {
      return sendSuccess(res, {
        ...base, eligible: false, reason: 'tier_required',
        requiredTier: {
          id: PARTY_REQUIRED_TIER.id, name_zh: PARTY_REQUIRED_TIER.name_zh,
          name_en: PARTY_REQUIRED_TIER.name_en, threshold: PARTY_REQUIRED_TIER.threshold
        },
        message: PARTY_TIER_REQUIRED_MESSAGE
      });
    }
    if (session.remaining <= 0) {
      return sendSuccess(res, {
        ...base, eligible: false, reason: 'session_full',
        message: '本场主厨 Party 已约满，请选择其他场次'
      });
    }
    return sendSuccess(res, { ...base, eligible: true, reason: 'ok' });
  })
);

app.post(
  '/api/events/chef-party/member-reserve',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    if (!canBuyChefParty(member)) {
      throw new ApiError(403, PARTY_TIER_REQUIRED_MESSAGE);
    }
    const sessionId = requireText((req.body || {}).sessionId, 'Party 场次', 20);
    const events = await readJson(DATA_FILES.events);
    const event = events.find((row) => row && row.id === 'chefParty');
    if (!event || event.active !== true) throw new ApiError(400, '主厨的 Party 当前不可预约');
    let saved = null;
    await mutateJson(DATA_FILES.orders, (orders) => {
      const sessions = upcomingPartySessions(event, orders);
      const session = sessions.find((row) => row.id === sessionId);
      if (!session) throw new ApiError(400, '该 Party 场次已结束或不存在');
      const sessionMonth = session.id.slice(0, 7);
      const conflict = orders.find((order) => order
        && orderHasEventId(order, 'chefParty')
        && tryNormalizeMemberPhone(order.phone) === member.phone
        && Array.isArray(order.items)
        && order.items.some((line) => line && line.eventId === 'chefParty'
          && String(line.sessionId || '').slice(0, 7) === sessionMonth));
      if (conflict) {
        throw new ApiError(409, conflict.status === 'paid'
          ? '您本月已预约过主厨的 Party，每人每月限 1 次'
          : '您本月已有一笔待支付的主厨 Party 订单，请先完成支付');
      }
      if (session.remaining <= 0) throw new ApiError(409, '本场主厨 Party 已约满，请选择其他场次');
      const now = nowIso();
      const datePart = todayLocal().replace(/-/g, '');
      let orderNo;
      do {
        orderNo = `FY${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      } while (orders.some((row) => row.orderNo === orderNo));
      saved = {
        id: randomId('order'),
        orderNo,
        customerName: member.name || MEMBER_DEFAULT_NAME,
        phone: member.phone,
        items: [{
          eventId: 'chefParty',
          menuId: 'event:chefParty',
          sessionId: session.id,
          sessionDate: session.date,
          sessionLabel_zh: session.label_zh,
          sessionLabel_en: session.label_en,
          name: `${event.title_zh} · ${session.label_zh}`,
          name_zh: `${event.title_zh} · ${session.label_zh}`,
          name_en: `${event.title_en} · ${session.label_en}`,
          price: 0,
          quantity: 1,
          subtotal: 0,
          options: null,
          tier: null,
          isEvent: true,
          memberBenefit: true
        }],
        total: 0,
        status: 'paid',
        paymentProvider: 'member-benefit',
        source: 'member-benefit',
        createdAt: now,
        paidAt: now,
        orderDate: todayLocal(),
        paidDate: todayLocal(),
        served: false
      };
      orders.push(saved);
    });
    const latestOrders = await readJson(DATA_FILES.orders);
    return sendSuccess(res, {
      order: serializeOrder(saved),
      event: publicEventPayload(event, latestOrders),
      free: true
    }, 201);
  })
);

app.get(
  '/api/events/mi-lunch/reservation',
  asyncRoute(async (req, res) => {
    const token = memberTokenFromRequest(req);
    if (!token) return sendSuccess(res, { reservations: [], eligible: null, requiredTier: miLunchRequiredTierPayload() });
    const hash = hashMemberToken(token);
    const members = await readJson(DATA_FILES.members);
    const member = members.find((row) => Array.isArray(row.sessionHashes) && row.sessionHashes.includes(hash));
    if (!member) return sendSuccess(res, { reservations: [], eligible: null, requiredTier: miLunchRequiredTierPayload() });
    const events = await readJson(DATA_FILES.events);
    const lunch = events.find((event) => event && event.id === 'miLunch');
    const upcomingIds = new Set(upcomingMiLunchSessions().map((session) => session.id));
    const reservations = (Array.isArray(lunch && lunch.reservations) ? lunch.reservations : [])
      .filter((row) => row && row.phone === member.phone && row.status !== 'cancelled' && upcomingIds.has(row.sessionId));
    return sendSuccess(res, {
      reservations: reservations.map(serializeEventReservation),
      eligible: canReserveMiLunch(member),
      requiredTier: miLunchRequiredTierPayload()
    });
  })
);

app.post(
  '/api/events/mi-lunch/reservations',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    if (!canReserveMiLunch(member)) {
      throw new ApiError(403, MI_LUNCH_TIER_REQUIRED_MESSAGE);
    }
    const body = req.body || {};
    const sessionId = requireText(body.sessionId, '场次', 80);
    const note = optionalText(body.note, '备注', 200);
    let saved = null;
    let updatedEvent = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const event = events.find((row) => row && row.id === 'miLunch');
      if (!event) throw new ApiError(404, '活动不存在');
      if (event.active !== true) throw new ApiError(400, '米总的午餐预约暂未开放');
      event.reservations = Array.isArray(event.reservations) ? event.reservations : [];
      const session = upcomingMiLunchSessions().find((item) => item.id === sessionId);
      if (!session) throw new ApiError(400, '该场次已结束或不存在');
      const existing = event.reservations.find((row) => row
        && row.phone === member.phone
        && row.sessionId === session.id
        && row.status !== 'cancelled');
      if (existing) throw new ApiError(409, '您已预约本场拍卖座位提醒，无需重复预约');
      saved = {
        id: randomId('lunchres'),
        phone: member.phone,
        name: member.name || MEMBER_DEFAULT_NAME,
        year: session.year,
        season: session.season,
        sessionId: session.id,
        sessionLabel_zh: session.label_zh,
        sessionLabel_en: session.label_en,
        sessionDate: session.date,
        status: 'pending',
        note,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      event.reservations.push(saved);
      event.updatedAt = nowIso();
      updatedEvent = event;
    });
    return sendSuccess(res, {
      reservation: serializeEventReservation(saved),
      event: publicEventPayload(updatedEvent, [])
    }, 201);
  })
);

app.get(
  '/api/admin/events',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const events = await readJson(DATA_FILES.events);
    const orders = await readJson(DATA_FILES.orders);
    return sendSuccess(res, events.map((event) => {
      const base = publicEventPayload(event, orders);
      if (event.kind === 'party') {
        const purchases = orders
          .filter((order) => orderHasEventId(order, 'chefParty'))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
          .map((order) => {
            const partyLine = (Array.isArray(order.items) ? order.items : [])
              .find((line) => line && line.eventId === 'chefParty') || {};
            return {
              orderId: order.id,
              orderNo: order.orderNo,
              phone: tryNormalizeMemberPhone(order.phone) || order.phone || '',
              customerName: order.customerName || '',
              sessionId: partyLine.sessionId || '',
              sessionLabel_zh: partyLine.sessionLabel_zh || '',
              sessionLabel_en: partyLine.sessionLabel_en || '',
              status: order.status,
              total: roundMoney(Number(order.total) || 0),
              createdAt: order.createdAt || null,
              paidAt: order.paidAt || null,
              served: order.served === true
            };
          });
        return { ...base, purchases };
      }
      const reservations = (Array.isArray(event.reservations) ? event.reservations : [])
        .slice()
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map(serializeEventReservation);
      const invitations = (Array.isArray(event.invitations) ? event.invitations : [])
        .slice()
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map(serializePrivateLunchInvitation);
      return { ...base, reservations, invitations };
    }));
  })
);

app.patch(
  '/api/admin/events/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    let updated = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const event = events.find((row) => row && row.id === req.params.id);
      if (!event) throw new ApiError(404, '活动不存在');
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') throw new ApiError(400, '活动状态不正确');
        event.active = body.active;
      }
      if (event.kind === 'party' && body.price !== undefined) {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0 || price > 1000000000) {
          throw new ApiError(400, 'Party 价格必须是不小于 0 的数字');
        }
        event.price = roundMoney(price);
      }
      if (event.kind === 'party' && body.sessionCapacity !== undefined) {
        const sessionCapacity = Number(body.sessionCapacity);
        if (!Number.isInteger(sessionCapacity) || sessionCapacity < 1 || sessionCapacity > 100) {
          throw new ApiError(400, '每场人数上限必须是 1–100 的整数');
        }
        event.sessionCapacity = sessionCapacity;
      }
      if (event.kind === 'lunch' && body.annualQuota !== undefined) {
        const quota = Number(body.annualQuota);
        if (!Number.isInteger(quota) || quota < 0 || quota > 1000) {
          throw new ApiError(400, '年度预约机会必须是 0–1000 的整数');
        }
        event.annualQuota = quota;
      }
      event.updatedAt = nowIso();
      updated = event;
    });
    const orders = updated && updated.kind === 'party' ? await readJson(DATA_FILES.orders) : [];
    return sendSuccess(res, publicEventPayload(updated, orders));
  })
);

app.patch(
  '/api/admin/events/:id/reservations/:reservationId',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const status = String((req.body || {}).status || '');
    if (!EVENT_RESERVATION_STATUSES.has(status)) throw new ApiError(400, '预约状态不正确');
    let updated = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const event = events.find((row) => row && row.id === req.params.id);
      if (!event) throw new ApiError(404, '活动不存在');
      const reservation = (Array.isArray(event.reservations) ? event.reservations : [])
        .find((row) => row && row.id === req.params.reservationId);
      if (!reservation) throw new ApiError(404, '预约记录不存在');
      reservation.status = status;
      reservation.updatedAt = nowIso();
      event.updatedAt = nowIso();
      updated = reservation;
    });
    return sendSuccess(res, serializeEventReservation(updated));
  })
);

app.delete(
  '/api/admin/events/:id/reservations/:reservationId',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const event = events.find((row) => row && row.id === req.params.id);
      if (!event) throw new ApiError(404, '活动不存在');
      const index = (Array.isArray(event.reservations) ? event.reservations : [])
        .findIndex((row) => row && row.id === req.params.reservationId);
      if (index === -1) throw new ApiError(404, '预约记录不存在');
      removed = event.reservations.splice(index, 1)[0];
      event.updatedAt = nowIso();
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// ---------------------------------------------------------------------------
// 会员活动通知（后台发布，会员中心 / 会员礼遇页「近期活动」面板展示）
// ---------------------------------------------------------------------------

function serializeNotification(row) {
  return {
    id: row.id,
    title: row.title || '',
    content: row.content || '',
    active: row.active !== false,
    publishedAt: row.publishedAt || row.createdAt || null,
    createdAt: row.createdAt || null,
    updatedAt: row.updatedAt || null
  };
}

function notificationTimestamp(row) {
  return String((row && (row.publishedAt || row.createdAt)) || '');
}

app.get(
  '/api/notifications',
  asyncRoute(async (req, res) => {
    const notifications = await readJson(DATA_FILES.notifications);
    return sendSuccess(res, notifications
      .filter((row) => row && row.active !== false)
      .sort((a, b) => notificationTimestamp(b).localeCompare(notificationTimestamp(a)))
      .map(serializeNotification));
  })
);

app.get(
  '/api/admin/notifications',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const notifications = await readJson(DATA_FILES.notifications);
    return sendSuccess(res, notifications
      .slice()
      .sort((a, b) => notificationTimestamp(b).localeCompare(notificationTimestamp(a)))
      .map(serializeNotification));
  })
);

app.post(
  '/api/admin/notifications',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const title = requireText(body.title, '活动标题', 80);
    const content = requireText(body.content, '活动内容', 500);
    const now = nowIso();
    const saved = {
      id: randomId('notice'),
      title,
      content,
      active: true,
      publishedAt: now,
      createdAt: now,
      updatedAt: now
    };
    await mutateJson(DATA_FILES.notifications, (rows) => {
      rows.unshift(saved);
    });
    return sendSuccess(res, serializeNotification(saved), 201);
  })
);

app.patch(
  '/api/admin/notifications/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    let updated = null;
    await mutateJson(DATA_FILES.notifications, (rows) => {
      const row = rows.find((item) => item && item.id === req.params.id);
      if (!row) throw new ApiError(404, '活动通知不存在');
      if (body.title !== undefined) row.title = requireText(body.title, '活动标题', 80);
      if (body.content !== undefined) row.content = requireText(body.content, '活动内容', 500);
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') throw new ApiError(400, '通知状态不正确');
        if (body.active && !row.publishedAt) row.publishedAt = nowIso();
        row.active = body.active;
      }
      row.updatedAt = nowIso();
      updated = row;
    });
    return sendSuccess(res, serializeNotification(updated));
  })
);

app.delete(
  '/api/admin/notifications/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.notifications, (rows) => {
      const index = rows.findIndex((item) => item && item.id === req.params.id);
      if (index === -1) throw new ApiError(404, '活动通知不存在');
      removed = rows.splice(index, 1)[0];
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// ---------------------------------------------------------------------------
// 藏境会员 · 米总私人午餐邀约（历史接口保留，不再在会员界面展示）
// ---------------------------------------------------------------------------

function serializePrivateLunchInvitation(invitation) {
  return {
    id: invitation.id,
    phone: invitation.phone,
    name: invitation.name || MEMBER_DEFAULT_NAME,
    preferredTime: invitation.preferredTime || '',
    status: invitation.status || 'pending',
    note: invitation.note || '',
    createdAt: invitation.createdAt || null,
    updatedAt: invitation.updatedAt || null
  };
}

function isInnerCircleMember(member) {
  return roundMemberSpend(member && member.total_spend) >= 1000000;
}

app.get(
  '/api/member/private-lunch',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    const events = await readJson(DATA_FILES.events);
    const lunch = events.find((event) => event && event.id === 'miLunch');
    const invitation = (Array.isArray(lunch && lunch.invitations) ? lunch.invitations : [])
      .find((row) => row && row.phone === member.phone) || null;
    return sendSuccess(res, {
      eligible: isInnerCircleMember(member),
      invitation: invitation ? serializePrivateLunchInvitation(invitation) : null
    });
  })
);

app.post(
  '/api/member/private-lunch',
  asyncRoute(async (req, res) => {
    const { member } = await findMemberForRequest(req);
    if (!isInnerCircleMember(member)) {
      throw new ApiError(403, '米总私人午餐邀约仅限藏境会员');
    }
    const preferredTime = requireText((req.body || {}).preferredTime, '邀约时间', 20);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(preferredTime)) {
      throw new ApiError(400, '请选择正确的邀约日期与时间');
    }
    if (preferredTime.slice(0, 10) < todayLocal()) {
      throw new ApiError(400, '请选择今天或之后的邀约时间');
    }
    let saved = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const lunch = events.find((event) => event && event.id === 'miLunch');
      if (!lunch) throw new ApiError(404, '活动不存在');
      lunch.invitations = Array.isArray(lunch.invitations) ? lunch.invitations : [];
      let invitation = lunch.invitations.find((row) => row && row.phone === member.phone);
      if (!invitation) {
        invitation = {
          id: randomId('privatelunch'),
          phone: member.phone,
          name: member.name || MEMBER_DEFAULT_NAME,
          preferredTime,
          status: 'pending',
          note: '',
          createdAt: nowIso(),
          updatedAt: nowIso()
        };
        lunch.invitations.push(invitation);
      } else {
        invitation.name = member.name || invitation.name || MEMBER_DEFAULT_NAME;
        invitation.preferredTime = preferredTime;
        invitation.status = 'pending';
        invitation.updatedAt = nowIso();
      }
      lunch.updatedAt = nowIso();
      saved = invitation;
    });
    return sendSuccess(res, { invitation: serializePrivateLunchInvitation(saved) });
  })
);

app.patch(
  '/api/admin/events/miLunch/private-invitations/:invitationId',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const status = String((req.body || {}).status || '');
    if (!EVENT_RESERVATION_STATUSES.has(status)) throw new ApiError(400, '邀约状态不正确');
    let updated = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const lunch = events.find((event) => event && event.id === 'miLunch');
      if (!lunch) throw new ApiError(404, '活动不存在');
      const invitation = (Array.isArray(lunch.invitations) ? lunch.invitations : [])
        .find((row) => row && row.id === req.params.invitationId);
      if (!invitation) throw new ApiError(404, '私人午餐邀约不存在');
      invitation.status = status;
      invitation.updatedAt = nowIso();
      lunch.updatedAt = nowIso();
      updated = invitation;
    });
    return sendSuccess(res, serializePrivateLunchInvitation(updated));
  })
);

app.delete(
  '/api/admin/events/miLunch/private-invitations/:invitationId',
  requireAdmin,
  asyncRoute(async (req, res) => {
    let removed = null;
    await mutateJson(DATA_FILES.events, (events) => {
      const lunch = events.find((event) => event && event.id === 'miLunch');
      if (!lunch) throw new ApiError(404, '活动不存在');
      const index = (Array.isArray(lunch.invitations) ? lunch.invitations : [])
        .findIndex((row) => row && row.id === req.params.invitationId);
      if (index === -1) throw new ApiError(404, '私人午餐邀约不存在');
      removed = lunch.invitations.splice(index, 1)[0];
      lunch.updatedAt = nowIso();
    });
    return sendSuccess(res, { id: removed.id });
  })
);

// ---------------------------------------------------------------------------
// 健康检查、404 与统一错误处理
// ---------------------------------------------------------------------------

app.get('/api/health', (req, res) => {
  return sendSuccess(res, { status: 'ok', time: nowIso() });
});

app.use('/api', (req, res) => {
  return sendError(res, '接口不存在', 404);
});

app.use((req, res) => {
  res.status(404).type('text/plain; charset=utf-8').send('404 Not Found');
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ApiError) {
    return sendError(res, err.message, err.status);
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, '菜品图片不能超过 8 MB', 413);
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
      return sendError(res, `每道菜最多 ${MAX_DISH_IMAGES} 张图片`, 400);
    }
    return sendError(res, '菜品图片上传失败，请检查文件后重试', 400);
  }
  if (err && err.type === 'entity.parse.failed') {
    return sendError(res, '请求体不是合法的 JSON', 400);
  }
  if (err && err.type === 'entity.too.large') {
    return sendError(res, '请求体过大', 413);
  }

  console.error('[server error]', err);
  return sendError(res, '服务器内部错误', 500);
});

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------

if (require.main === module) {
  console.error('Use npm start to run both services.');
  process.exitCode = 1;
}

module.exports = { app, ensureDataFiles };
