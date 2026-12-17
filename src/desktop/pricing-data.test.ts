import { describe, expect, it } from 'vitest';
import { formatYuan, getPublicPrices, priceCatalog } from './pricing-data';

describe('HooksAI default group CNY snapshot', () => {
  const { prices, unpriced } = priceCatalog;
  const rate = (model: string, quality: string, condition = '') =>
    prices.find(item => item.model === model && item.quality === quality && item.condition === condition);
  it('retains every priced tier and distinguishes other routes from free inputs', () => {
    expect(new Set(prices.map(r => r.model)).size).toBe(60);
    expect(new Set(prices.filter(r=>r.category==='video').map(r => r.model)).size).toBe(28);
    expect(prices).toHaveLength(550);
    expect(new Set(prices.map(r=>JSON.stringify([r.model,r.quality,r.condition]))).size).toBe(prices.length);
    expect(unpriced).toHaveLength(4);
    for (const r of prices) {
      expect(r.yuan).toBeGreaterThan(0);
      expect(r.channels.length).toBeGreaterThan(0);
      expect((r.unit === 'image') === (r.category === 'image')).toBe(true);
      if (r.inputYuan !== undefined) expect(r.unit).toBe('second');
    }
    expect(rate('doubao-seedance-2-0-260128','720p')?.channels).toHaveLength(2);
    expect(rate('doubao-seedance-2-0-mini-260615','480p')).toMatchObject({yuan:0.100625,inputYuan:0});
    expect(formatYuan(0.100625)).toBe('¥0.100625');
    expect(formatYuan(0.2)).toBe('¥0.20');
  });
  it('accounts for reference fees, condition-dependent prices and sound separately', () => {
    expect(rate('doubao-seedance-2-5','720p')).toMatchObject({yuan:0.604,inputYuan:0.16});
    expect(rate('doubao-seedance-2-5','4K')).toMatchObject({yuan:2.5,inputYuan:1.2});
    expect(rate('doubao-seedance-2-5-260628','4K')?.yuan).toBe(2.2);
    expect(rate('doubao-seedance-2-5-flash-261115','720p','有参考视频')?.yuan).toBe(0.6);
    expect(rate('doubao-seedance-2-5-flash-261115','720p','无参考视频')?.yuan).toBe(0.43);
    expect(rate('wan-3.0-k','480p')).toMatchObject({yuan:0.12,inputYuan:0.12,inputRounding:'ceil',warning:expect.stringContaining('0.065')});
    expect(rate('kling-3.0-pro','1080p','有声')?.yuan).toBe(0.3);
    expect(rate('kling-3.0-pro','1080p','无声')?.yuan).toBe(0.2);
  });
  it('keeps price filters exact, typed, bounded, and fully pageable', () => {
    const first = getPublicPrices();
    expect(first.models).toHaveLength(60);
    expect(first.nextOffset).toBe(50);
    expect(getPublicPrices({offset: first.nextOffset, limit:1}).prices[0]).toMatchObject(prices[50]);
    expect(getPublicPrices({offset:540}).nextOffset).toBeNull();
    expect(getPublicPrices({model:'wan-3.0'}).prices).toHaveLength(3);
    expect(getPublicPrices({model:'wan'}).total).toBe(0);
    expect(getPublicPrices({unit:'million_tokens'}).total).toBe(20);
    expect(getPublicPrices({category:'image'}).total).toBe(464);
    expect(getPublicPrices({model:'ideogram-4.0'}).prices[0]).toMatchObject({unit:'image',yuan:0.14});
    expect(getPublicPrices({model:'seedance-2.5-g-token'}).prices[0]).not.toHaveProperty('yuanPerSecond');
    expect(rate('seedance-2.5-g-token','720p','有参考视频')).toMatchObject({unit:'million_tokens',yuan:24.36});
    for (const args of [{offset:-1},{limit:51},{limit:0},{category:'audio'},{unit:'minute'},{foo:1},{model:''}]) {
      expect(() => getPublicPrices(args)).toThrow();
    }
  });
});
