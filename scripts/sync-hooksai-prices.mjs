// Offline import of public /api/pricing and /api/status responses. Never execute provider expressions.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [pricingPath, statusPath, date] = process.argv.slice(2);
assert(pricingPath && statusPath && date, 'Usage: node scripts/sync-hooksai-prices.mjs pricing.json status.json YYYY-MM-DD');
assert.equal(new Date(date).toISOString().slice(0, 10), date);
const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const pricing = read(pricingPath);
const status = read(statusPath);
const usdToCny = status.data.usd_exchange_rate;
assert(status.success && pricing.success && pricing.pricing_version && pricing.data.length);
assert.equal(status.data.quota_display_type, 'CNY');
assert.equal(pricing.group_ratio.default, 1);
assert(Number.isFinite(usdToCny) && usdToCny > 0);
const yuan = usd => Number((usd * usdToCny).toFixed(8));
const rows = new Map();
const unpriced = [];
const units = { seconds: 'second', tokens: 'million_tokens', image_count: 'image' };
const conditions = { none: '无参考视频', video: '有参考视频', with_audio: '有声', silent: '无声' };

for (const { model_name: model, description = '', billing_plugin_variants: variants } of pricing.data) {
  assert(/^[\w.-]+$/.test(model) && variants.length, model);
  for (const { plugin_key: channel, billing_mode: mode, billing_expr: expr, billing_usage_schema: schema } of variants) {
    if (mode === 'ratio' && !expr) {
      unpriced.push({ model, channel, mode });
      continue;
    }
    assert.equal(mode, 'tiered_expr', model);
    let body = expr;
    let extra;
    if (expr.startsWith('v1:')) {
      // Seedance 2.5 A has a separate, resolution-dependent charge in CNY.
      const match = /^v1:\((.+)\) \+ u\("input_video_seconds"\) \* \(u\("resolution"\) == "480p" \? ([\d.]+) : u\("resolution"\) == "720p" \? ([\d.]+) : u\("resolution"\) == "4k" \? ([\d.]+) : ([\d.]+)\) \/ ([\d.]+)$/.exec(expr);
      assert(match && Number(match[6]) === usdToCny && model === 'doubao-seedance-2-5', model);
      body = match[1];
      extra = { '480p': +match[2], '720p': +match[3], '4k': +match[4], '1080p': +match[5] };
    }
    const specs = schema.spec?.enum;
    const tiers = body.split(' : ');
    if (specs) assert.equal(tiers.length, specs.length, model);
    for (const [index, tier] of tiers.entries()) {
      const parts = tier.split(' ? ');
      assert.equal(parts.length, index === tiers.length - 1 ? 1 : 2, model);
      const match = /^tier\("([\w]+)", (.+)\)$/.exec(parts.pop());
      assert(match, model);
      const [, label, sum] = match;
      const rates = new Map();
      for (const term of sum.split(' + ')) {
        const rate = /^u\("(seconds|tokens|input_video_seconds|image_count)"\) \* (\d+(?:\.\d+)?)( \/ 1000000)?$/.exec(term);
        assert(rate && !rates.has(rate[1]) && !!rate[3] === (rate[1] === 'tokens'), model);
        rates.set(rate[1], yuan(Number(rate[2])));
      }
      const input = rates.get('input_video_seconds');
      rates.delete('input_video_seconds');
      assert.equal(rates.size, 1, model);
      const [kind, price] = [...rates][0];
      const unit = units[kind];
      const category = unit === 'image' ? 'image' : 'video';
      let quality, condition = '', predicate;
      if (category === 'image') {
        quality = specs?.[index] ?? '默认规格';
        assert(label === (specs ? 'image_' + (index + 1) : 'image'), model);
        predicate = 'u("spec") == "' + quality + '"';
      } else if (label === 'with_audio' || label === 'silent') {
        assert.equal(schema.resolution.enum.length, 1, model);
        quality = schema.resolution.enum[0];
        condition = conditions[label];
        predicate = 'u("sound") == "' + (label === 'silent' ? 'off' : 'on') + '"';
      } else {
        assert(/^(?:\d+p|4k)(?:_none|_video)?$/.test(label), model);
        const [resolution, reference] = label.split('_');
        quality = resolution === '4k' ? '4K' : resolution;
        condition = conditions[reference] ?? '';
        predicate = 'u("resolution") == "' + resolution + '"' + (reference ? ' && u("video_input") == "' + reference + '"' : '');
      }
      if (parts.length) assert.equal(parts[0], predicate, model);
      const row = { model, category, unit, quality, condition, yuan: price };
      if (description.includes('不另加参考视频时长')) row.note = '按有无参考视频分档，不另计参考视频时长。';
      if (description.includes('不支持视频参考')) row.note = '不支持视频参考。';
      if (category === 'image' && !specs && description.includes('1024×1024、1536×1024、1024×1536') && description.includes('不支持参考图')) {
        row.note = '单次 1 张，不支持参考图。支持 1024×1024、1536×1024、1024×1536。';
      }
      if (input !== undefined || extra || description.includes('参考视频输入免费')) {
        row.inputYuan = extra ? extra[label] : input ?? 0;
        assert(unit === 'second' && Number.isFinite(row.inputYuan) && row.inputYuan >= 0, model);
      }
      if (model === 'wan-3.0-k') {
        assert(description.includes('向上取整'), model);
        row.inputRounding = 'ceil';
        if (label === '480p' && description.includes('¥0.065/秒') && row.inputYuan === 0.12) {
          row.warning = '参考视频费有差异，公开公式为 ¥0.12/秒，模型说明为 ¥0.065/秒，请向服务商确认。';
        }
      }
      assert(Number.isFinite(price) && price > 0, model);
      const key = JSON.stringify(row);
      if (!rows.has(key)) rows.set(key, { ...row, channels: [] });
      rows.get(key).channels.push(channel);
    }
  }
}
const compare = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const prices = [...rows.values()].sort((a, b) => compare(b.category, a.category) || compare(a.model, b.model)
  || compare(a.quality.replace(/^4K$/, '4096p'), b.quality.replace(/^4K$/, '4096p')) || compare(a.condition, b.condition));
for (const row of prices) row.channels.sort();
unpriced.sort((a, b) => compare(a.model, b.model) || compare(a.channel, b.channel));
const catalog = { date, source: 'https://hooksai.top/pricing', version: pricing.pricing_version, usdToCny, prices, unpriced };
writeFileSync(new URL('../src/desktop/hooksai-prices.json', import.meta.url), JSON.stringify(catalog, null, 2) + '\n');
console.log(pricing.data.length, 'models,', prices.length, 'prices,', unpriced.length, 'unpriced routes');
