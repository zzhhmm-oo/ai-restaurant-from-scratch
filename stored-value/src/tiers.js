/**
 * 悠然储值卡 · 卡等定义
 *
 * 规则（服务端唯一事实来源）：
 * 1. 常设五等：按「累计成功储值金额」计算，达到档位即升级，消费余额不会降级。
 * 2. 隐藏等级「藏境卡」：仅通过成功支付 ¥1,000,000 档位获得，
 *    且全站仅有前 10 位不同的持卡人可以获得，按支付到账的先后顺序授予
 *    NO.001 – NO.010。待支付订单不占用名额。
 * 3. 名额授完后，¥1,000,000 档位仍可继续储值并全额入账，但只按累计储值
 *    计算常设卡等（此时为最高的「至臻典藏卡」），不再授予藏境卡。
 */

export const HIDDEN_QUOTA = 10;

/** @typedef {{id:string,rank:number,nameZh:string,nameEn:string,latin:string,amount:number,tagline:string,description:string,glyph:string,hidden:boolean}} Tier */

/** @type {ReadonlyArray<Tier>} */
export const REGULAR_TIERS = Object.freeze([
  Object.freeze({
    id: 'qinglan',
    rank: 1,
    nameZh: '青岚卡',
    nameEn: 'Qinglan',
    latin: 'VERDANT',
    amount: 5_000,
    tagline: '山色入席，悠然启程',
    description: '一抹青岚，是初识悠然的见面礼。累计储值满 ¥5,000，即可启封第一张储值卡。',
    glyph: '岚',
    memberTierZh: '知味会员',
    memberTierEn: 'Taster Member',
    benefitsZh: ['生日当天用餐 95 折', '用餐赠送饮品'],
    benefitsEn: ['5% off dining on your birthday', 'A complimentary drink with your meal'],
    hidden: false
  }),
  Object.freeze({
    id: 'zhiwei',
    rank: 2,
    nameZh: '知味卡',
    nameEn: 'Zhiwei',
    latin: 'SAVOR',
    amount: 10_000,
    tagline: '一席知味，四季相随',
    description: '从第一口时令到四季轮转，知味者，更懂悠然。累计储值满 ¥10,000 升级。',
    glyph: '味',
    memberTierZh: '知味会员',
    memberTierEn: 'Taster Member',
    benefitsZh: ['生日当天用餐 95 折', '用餐赠送饮品'],
    benefitsEn: ['5% off dining on your birthday', 'A complimentary drink with your meal'],
    hidden: false
  }),
  Object.freeze({
    id: 'jinyan',
    rank: 3,
    nameZh: '金宴卡',
    nameEn: 'Jinyan',
    latin: 'GILDED FEAST',
    amount: 50_000,
    tagline: '金樽设宴，灯火可亲',
    description: '鎏金为宴，为每一次值得庆祝的相聚。累计储值满 ¥50,000 升级。',
    glyph: '宴',
    memberTierZh: '金宴会员',
    memberTierEn: 'Golden Table',
    benefitsZh: ['平时用餐 9 折'],
    benefitsEn: ['10% off regular dining'],
    hidden: false
  }),
  Object.freeze({
    id: 'xuanyu',
    rank: 4,
    nameZh: '玄玉卡',
    nameEn: 'Xuanyu',
    latin: 'OBSIDIAN JADE',
    amount: 100_000,
    tagline: '玄玉温润，藏锋于内',
    description: '墨底蕴玉，献给懂得分寸与留白的品味之人。累计储值满 ¥100,000 升级。',
    glyph: '玉',
    memberTierZh: '主厨挚友',
    memberTierEn: "Chef's Circle",
    benefitsZh: ['用餐 85 折', '可预约主厨每月精选 Party'],
    benefitsEn: ['15% off dining', "Reserve the chef's monthly featured Party"],
    hidden: false
  }),
  Object.freeze({
    id: 'legend',
    rank: 5,
    nameZh: '至臻典藏卡',
    nameEn: 'Legacy',
    latin: 'LEGACY COLLECTION',
    amount: 500_000,
    tagline: '一席典藏，致敬至臻',
    description: '常规卡等之巅，黑金礼赞，致敬一路同行的至臻之选。累计储值满 ¥500,000 升级。',
    glyph: '藏',
    memberTierZh: '至臻典藏',
    memberTierEn: 'Legacy Circle',
    benefitsZh: ['开通参与米总的午餐的拍卖资格'],
    benefitsEn: ['Unlocks eligibility to join Mr. Mi’s lunch auction'],
    hidden: false
  })
]);

/** @type {Tier} */
export const HIDDEN_TIER = Object.freeze({
  id: 'innercircle',
  rank: 6,
  nameZh: '藏境卡',
  nameEn: 'Inner Circle',
  latin: 'THE INNER CIRCLE',
  amount: 1_000_000,
  tagline: '十席藏境，各有其名',
  description: '不列于常设卡册的隐藏典藏。仅授予首批十位成功储值 ¥1,000,000 的会员，每一张皆有独立编号。',
  glyph: '境',
  memberTierZh: '藏境会员',
  memberTierEn: 'Inner Circle',
  benefitsZh: ['一年免费赠送 3 次主厨 Party', '与创始人刘总的一次下午茶（仅限一次）'],
  benefitsEn: ['3 Chef Parties free every year', 'One afternoon tea with founder Mr. Liu (once only)'],
  hidden: true
});

/** @type {ReadonlyArray<Tier>} */
export const ALL_TIERS = Object.freeze([...REGULAR_TIERS, HIDDEN_TIER]);

const BY_ID = new Map(ALL_TIERS.map((tier) => [tier.id, tier]));

export function getTier(id) {
  return BY_ID.get(String(id || '')) || null;
}

export function isHiddenTier(tier) {
  return Boolean(tier && tier.hidden === true && tier.id === HIDDEN_TIER.id);
}

/**
 * 根据累计已支付储值金额与隐藏卡编号计算当前卡等。
 * 未达首档（或尚未储值）时返回 null，前端展示「待启封」。
 * @param {number} cumulativePaid
 * @param {number|null|undefined} hiddenSerial
 */
export function resolveCard(cumulativePaid, hiddenSerial) {
  const total = Math.max(0, Number(cumulativePaid) || 0);
  let regular = null;
  for (const tier of REGULAR_TIERS) {
    if (total >= tier.amount) regular = tier;
  }
  if (Number.isInteger(hiddenSerial) && hiddenSerial >= 1 && hiddenSerial <= HIDDEN_QUOTA) {
    return { tier: HIDDEN_TIER, regularTier: regular, hiddenSerial };
  }
  return { tier: regular, regularTier: regular, hiddenSerial: null };
}

/**
 * 距下一张常设卡的进度。隐藏卡持卡人不再有升级进度。
 * @param {number} cumulativePaid
 * @param {Tier|null} currentTier
 */
export function nextRegularTier(cumulativePaid, currentTier) {
  if (currentTier && currentTier.hidden) return null;
  const total = Math.max(0, Number(cumulativePaid) || 0);
  return REGULAR_TIERS.find((tier) => tier.amount > total) || null;
}
