import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Image, Search, Video } from 'lucide-react';
import contactQr from '../assets/canvdoai-wechat-contact.png';
import { priceCatalog, formatYuan, unitLabel } from './pricing-data';
import './pricing.css';

type Rate = (typeof priceCatalog.prices)[number];
type Unit = Rate['unit'];
type Category = Rate['category'] | 'all';

const categories = {all:'全部', video:'视频', image:'图片'};
const quantities = {second:'输出秒数', image:'生成张数', million_tokens:'计费 Token 数'};
const initialAmounts = {second:'10', image:'1', million_tokens:'1000000'};
const units = Object.keys(quantities) as Unit[];
const normalize = (text:string) => text.toLowerCase().replace(/[\s._-]+/g,'');
const groups = new Map<string,Rate[]>();
for (const price of priceCatalog.prices) {
  const list = groups.get(price.model) ?? [];
  list.push(price);
  groups.set(price.model, list);
}
const models = [...groups].map(([model,rates]) => ({
  model, rates, category:rates[0].category, unit:rates[0].unit,
  minimum:Math.min(...rates.map(r=>r.yuan)),
})).sort((a,b) => b.category.localeCompare(a.category) || a.model.localeCompare(b.model,'en',{numeric:true}));

function estimate(rate:Rate,amount:number,seconds:number) {
  const billable = rate.unit==='million_tokens' ? amount / 1_000_000 : amount;
  const reference = rate.inputRounding==='ceil' ? Math.ceil(seconds) : seconds;
  return formatYuan(rate.yuan*billable+(rate.inputYuan??0)*reference);
}

function PriceDetails({rates}:{rates:Rate[]}) {
  const {model,unit,category} = rates[0];
  const [amount,setAmount] = useState(initialAmounts[unit]);
  const [reference,setReference] = useState('0');
  const hasInput = rates.some(r=>r.inputYuan!==undefined);
  const hasConditions = rates.some(r=>r.condition);
  const extraChannels = priceCatalog.unpriced.filter(r=>r.model===model);
  const commonChannels = rates.every(r=>r.channels.join()===rates[0].channels.join());
  const output = Number(amount), input = Number(reference);
  const valid = output>0 && output<=Number.MAX_SAFE_INTEGER && (unit==='second'||Number.isInteger(output))
    && (!hasInput||(reference!==''&&input>=0&&input<=Number.MAX_SAFE_INTEGER));
  return <article className="price-detail" aria-label="模型报价明细">
    <header>
      <span>{categories[category]}生成　/　人民币</span>
      <h2>{model}</h2>
      {rates[0].note&&<p>{rates[0].note}</p>}
      {commonChannels&&<p>报价线路　{rates[0].channels.join('、')}</p>}
      {extraChannels.length>0&&<p className="price-warning">另有 {extraChannels.map(r=>r.channel).join('、')} 倍率线路，未公布固定单价，不纳入以下试算。</p>}
    </header>
    <div className="price-calculator">
      <label>{quantities[unit]}<input type="number" min={unit==='second'?0:1} step={unit==='second'?'any':1} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      {hasInput&&<label>参考视频总秒数<input type="number" min="0" step="any" value={reference} onChange={e=>setReference(e.target.value)}/></label>}
      <p>修改用量可对比各档费用，试算不提交生成。{rates.some(r=>r.inputRounding==='ceil')&&'参考时长向上取整到秒。'}</p>
    </div>
    {!valid&&<p className="price-warning" role="alert">请填写有效的正数用量。图片张数和 Token 数须为整数，参考秒数可填 0。</p>}
    {rates.filter(r=>r.warning).map(r=><p className="price-warning" key={r.quality}>{r.quality}　{r.warning}</p>)}
    <div className="price-scroll">
      <table className="pricing-table" aria-label={model+' 规格价格'}>
        <thead><tr>
          <th scope="col">规格</th>
          {hasConditions&&<th scope="col">计费条件</th>}
          {!commonChannels&&<th scope="col">线路</th>}
          <th scope="col">单价 / {unitLabel[unit]}</th>
          {hasInput&&<th scope="col">参考输入 / 秒</th>}
          <th scope="col">预估费用</th>
        </tr></thead>
        <tbody>{rates.map(rate=><tr key={JSON.stringify([rate.quality,rate.condition,rate.channels])}>
          <th scope="row">{rate.quality||'默认'}</th>
          {hasConditions&&<td>{rate.condition||'—'}</td>}
          {!commonChannels&&<td>{rate.channels.join('、')}</td>}
          <td>{formatYuan(rate.yuan)}</td>
          {hasInput&&<td>{rate.inputYuan===undefined?'未单列':formatYuan(rate.inputYuan)}</td>}
          <td><strong>{!valid?'—':input>0&&rate.warning?'请核价':estimate(rate,output,input)}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="price-footnote">试算仅包含已列出的计费项。{category==='video'&&!hasInput&&'未单列参考视频输入价的线路，请按表中适用条件核价。'}可用模型和最终费用以当前接口及服务商账单为准。</p>
  </article>;
}

export function PricingPage() {
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState<Category>('all');
  const [unit,setUnit] = useState<Unit|'all'>('all');
  const [selected,setSelected] = useState('');
  const matches = models.filter(m=>(category==='all'||m.category===category)&&(unit==='all'||m.unit===unit)
    &&normalize(m.model).includes(normalize(query)));
  const shown = matches.find(m=>m.model===selected)??matches[0];
  function chooseCategory(next:Category) {
    setCategory(next);
    if (next!=='all'&&unit!=='all'&&((next==='image')!==(unit==='image')))setUnit('all');
  }
  function chooseUnit(next:Unit|'all') {
    setUnit(next);
    if (next!=='all'&&category!=='all')setCategory(next==='image'?'image':'video');
  }
  function clear(){setQuery('');setCategory('all');setUnit('all');setSelected('');}
  return (
    <section className="desk-page pricing-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">HOOKSAI　/　默认分组　/　{priceCatalog.date}</span>
          <h1>模型 API 报价</h1>
          <p>收录 {models.length} 个模型，{priceCatalog.prices.length} 档公开报价。数据来源 <span className="price-source">{priceCatalog.source}</span></p>
        </div>
        <Link className="pricing-contact-link" to="/contact">扫码联系客服</Link>
      </div>
      <div className="price-tools">
        <label className="price-search">
          <Search size={17} aria-hidden/>
          <input type="search" placeholder="搜索模型名称或 ID" aria-label="搜索模型" value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>
        <div className="price-switch" role="group" aria-label="模型类型">
          {(Object.keys(categories) as Category[]).map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>chooseCategory(c)}>{categories[c]}</button>)}
        </div>
        <select aria-label="计价单位" value={unit} onChange={e=>chooseUnit(e.target.value as Unit|'all')}>
          <option value="all">全部计价单位</option>
          {units.map(u=><option key={u} value={u}>按{unitLabel[u]}</option>)}
        </select>
        <button type="button" className="price-reset" onClick={clear}>重置</button>
      </div>
      {shown?<div className="price-layout">
        <section className="price-models" aria-label="模型列表">
          <div className="price-count" role="status">匹配 {matches.length} 个模型</div>
          <div className="price-options" key={category+unit+query}>
            {matches.map(m=>{
              const Icon=m.category==='image'?Image:Video;
              return <button key={m.model} type="button" aria-pressed={shown.model===m.model} onClick={()=>setSelected(m.model)}>
                <Icon size={17} aria-hidden/><span><strong>{m.model}</strong><small>{formatYuan(m.minimum)} / {unitLabel[m.unit]}{m.rates.length>1?' 起':''}　·　{m.rates.length} 档</small></span>
                <ChevronRight size={14} aria-hidden/>
              </button>;
            })}
          </div>
        </section>
        <PriceDetails key={shown.model} rates={shown.rates}/>
      </div>:<div className="price-empty" role="status">未找到符合条件的模型。请检查名称或重置筛选。</div>}
      <footer className="pricing-callout">
        <div><strong>CanvDoAI 服务咨询</strong><p>采购与充值前，请确认模型、线路和额度有效期。</p><a href="mailto:chenmomo3253@gmail.com">chenmomo3253@gmail.com</a></div>
        <img src={contactQr} alt="CanvDoAI 官方微信二维码"/>
      </footer>
    </section>
  );
}
