import snapshot from './hooksai-prices.json';

export const unitLabel = { second: '秒', image: '张', million_tokens: '百万 Token' } as const;
export interface PublicRate {
  model: string;
  category: 'video' | 'image';
  quality: string;
  condition: string;
  channels: string[];
  unit: keyof typeof unitLabel;
  yuan: number;
  inputYuan?: number;
  inputRounding?: 'ceil';
  warning?: string;
  note?: string;
}
export const priceCatalog = snapshot as Omit<typeof snapshot, 'prices'> & { prices: PublicRate[] };
const formatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
export const formatYuan = (amount: number) => '¥' + formatter.format(amount);

export const priceQuerySchema = {
  type: 'object', additionalProperties: false,
  properties: {
    model: {type: 'string', minLength: 1, description: '完整模型 ID，例如 wan-3.0'},
    category: {type: 'string', enum: ['video', 'image']},
    unit: {type: 'string', enum: Object.keys(unitLabel)},
    offset: {type: 'integer', minimum: 0},
    limit: {type: 'integer', minimum: 1, maximum: 50, default: 50},
  },
} as const;

export function getPublicPrices(query: Record<string, unknown> = {}) {
  const { model, category, unit, offset = 0, limit = 50 } = query;
  if (Object.keys(query).some(key => !Object.hasOwn(priceQuerySchema.properties, key))
    || (model !== undefined && (typeof model !== 'string' || !model.trim()))
    || (category !== undefined && category !== 'video' && category !== 'image')
    || (unit !== undefined && (typeof unit !== 'string' || !Object.hasOwn(unitLabel, unit)))
    || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0
    || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('请核对报价筛选条件，offset 须为非负整数，limit 须为 1–50 的整数。');
  }
  const { date, source, version, usdToCny, prices, unpriced } = priceCatalog;
  const matches = prices.filter(rate => (!model || rate.model === model)
    && (!category || rate.category === category) && (!unit || rate.unit === unit));
  const models = [...new Set(matches.map(rate => rate.model))];
  return {
    source, date, version, usdToCny, currency: 'CNY', models,
    notice: 'HooksAI 默认分组公开报价快照。yuan 按 unit 计，inputYuan 为另计参考视频每秒价格，ceil 表示参考总秒数向上取整。遇 warning 请核价。模型权限与扣费以当前接口及账单为准。',
    total: matches.length, offset, nextOffset: offset + limit < matches.length ? offset + limit : null,
    prices: matches.slice(offset, offset + limit).map(rate => rate.unit === 'second' ? { ...rate, yuanPerSecond: rate.yuan } : rate),
    unpriced: unpriced.filter(route => models.includes(route.model)),
  };
}
