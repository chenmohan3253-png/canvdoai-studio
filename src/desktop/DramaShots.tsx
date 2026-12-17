import {useRef, useState} from 'react';
import {ArrowDown, ArrowUp, Check, LocateFixed, Pencil, Plus} from 'lucide-react';
import type {VideoProviderModel} from '../video-studio/types';
import type {CanvasDocument, CanvasNode, StudioAsset} from './canvas-model';
import {orderedShots, type ShotPatch} from './drama-board';
import {VIDEO_INPUT_LABELS, videoInputs} from './video-inputs';
import './drama-shots.css';

interface Props {
  doc: CanvasDocument;
  assets: StudioAsset[];
  disabled: boolean;
  onPatch: (patch: Record<string,unknown>)=>Promise<void>;
  onOpen: (nodeId:string)=>void;
  models?: VideoProviderModel[];
  onDirty?: (dirty:boolean)=>void;
}
function roles(node?:CanvasNode){
  const c=node?.data.assetContext;
  return [...new Set([...(c?.characterIds||[]),...(c?.characterId?[c.characterId]:[])])];
}
function formValues(doc:CanvasDocument, node?:CanvasNode){
  const used=new Set(orderedShots(doc).map(n=>n.data.assetContext?.shotId));
  let number=1;
  const nextId=()=>'S'+String(number).padStart(2,'0');
  while(used.has(nextId()))number++;
  const data=node?.data;
  return {
    shotId:data?.assetContext?.shotId||nextId(), sceneId:data?.assetContext?.sceneId||'',
    characters:roles(node).join(', '), dialogue:doc.drama?.dialogues.find(d=>d.nodeId===node?.id)?.text||'',
    prompt:data?.prompt||'', model:data?.model||'', resolution:data?.resolution||'480p',
    aspectRatio:data?.aspectRatio||'9:16', duration:String(data?.duration??5),
  };
}
type Values=ReturnType<typeof formValues>;
interface Edit {
  id?:string; canvas:string; revision:number; hasId:boolean;
  original: Values; values: Values;
}

function shotPayload(edit:Edit, shots:CanvasNode[]):ShotPatch {
  const {values:v,original:before,id}=edit;
  const shotId=v.shotId.trim();
  if(!shotId)throw Error('请填写镜号。');
  if(shots.some(n=>n.id!==id&&n.data.assetContext?.shotId===shotId))throw Error('本集已有同名镜号，请换一个镜号。');
  const shot:ShotPatch=id?{nodeId:id,shotId}:{shotId};
  if(!id||before.characters!==v.characters){
    const ids=v.characters.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean);
    if(ids.length>80||ids.some(s=>s.length>160))throw Error('每镜最多 80 个角色，每个 ID 最长 160 字符。');
    if(new Set(ids).size!==ids.length)throw Error('角色 ID 重复，请核对。');
    if(id||ids.length)shot.characterIds=ids;
  }
  if(!id||before.duration!==v.duration){
    const duration=Number(v.duration);
    if(!Number.isFinite(duration)||duration<=0||duration>3600)throw Error('计划时长须大于 0 秒且不超过 3600 秒。');
    shot.duration=duration;
  }
  for(const key of ['sceneId','dialogue','prompt','model','resolution','aspectRatio'] as const){
    if(id&&before[key]===v[key])continue;
    const value=key==='sceneId'?v[key].trim():v[key];
    if(id||value)shot[key]=value;
  }
  return shot;
}
function choices(items:string[]|undefined,current:string){
  return [...new Set([current,...(items||[])])].map(x=><option key={x} value={x}>{x}</option>);
}

export default function DramaShots({doc,assets,disabled,onPatch,onOpen,onDirty,models=[]}:Props){
  const shots=orderedShots(doc);
  const [edit,setEdit]=useState<Edit>();
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  const writing=useRef(false);
  const locked=disabled||working;
  const stale=edit&&(edit.canvas!==doc.id||edit.revision!==doc.revision);
  const localAssets=assets.filter(a=>a.origin.projectId===doc.projectId&&a.libraryScope!=='shared');
  const model=models.find(m=>m.id===edit?.values.model);
  function begin(node?:CanvasNode){
    const original=formValues(doc,node);
    setError('');
    setEdit({id:node?.id,canvas:doc.id,revision:doc.revision,hasId:!!node?.data.assetContext?.shotId,original,values:original});
    if(!node)onDirty?.(true);
  }
  function update(fields:Partial<Values>){
    if(!edit)return;
    setEdit({...edit,values:{...edit.values,...fields}});
    setError('');onDirty?.(true);
  }
  function cancel(){
    setError('');setEdit(undefined);onDirty?.(false);
  }
  async function commit(patch:Record<string,unknown>){
    if(locked||writing.current||stale)return;
    writing.current=true;setWorking(true);setError('');
    try{await onPatch(patch);cancel();}
    catch(e){setError(e instanceof Error?e.message:'未保存，请重试。');}
    finally{writing.current=false;setWorking(false);}
  }
  function move(index:number,offset:number){
    const order=shots.map(n=>n.id),to=index+offset;
    if(to<0||to>=order.length||edit)return;
    [order[index],order[to]]=[order[to],order[index]];
    void commit({order});
  }
  function editor(){
    if(!edit)return null;
    const v=edit.values;
    function selectModel(id:string){
      const m=models.find(item=>item.id===id);
      if(!m){update({model:id});return;}
      update({model:id,
        resolution:m.resolutions.includes(v.resolution)?v.resolution:m.resolutions[0]||v.resolution,
        aspectRatio:m.aspectRatios.includes(v.aspectRatio)?v.aspectRatio:m.aspectRatios[0]||v.aspectRatio});
    }
    return <div className="ds-editor">
      <h3>{edit.id?'编辑镜头':'新增镜头'}</h3>
      {stale&&<p role="alert">画布已更新。请复制需要保留的内容，取消后重新打开最新镜头。</p>}
      <fieldset disabled={locked}>
        <div className="ds-meta">
          <label>镜号<input value={v.shotId} maxLength={160} readOnly={edit.hasId||stale} onChange={e=>update({shotId:e.target.value})}/></label>
          <label>场景 ID<input value={v.sceneId} maxLength={160} readOnly={stale} onChange={e=>update({sceneId:e.target.value})}/></label>
          <label>出场角色 ID<input value={v.characters} readOnly={stale} placeholder="用逗号分隔，如 C01, C02" onChange={e=>update({characters:e.target.value})}/></label>
        </div>
        <div className="ds-settings">
          <label>视频模型<select value={v.model} disabled={stale} onChange={e=>selectModel(e.target.value)}>
            <option value="">待指定</option>
            {!!v.model&&!model&&<option value={v.model}>{v.model}（待核对）</option>}
            {models.map(m=><option key={m.id} value={m.id}>{m.name||m.id}</option>)}
          </select></label>
          <label>分辨率<select value={v.resolution} disabled={stale||!model} onChange={e=>update({resolution:e.target.value})}>{choices(model?.resolutions,v.resolution)}</select></label>
          <label>画幅<select value={v.aspectRatio} disabled={stale||!model} onChange={e=>update({aspectRatio:e.target.value})}>{choices(model?.aspectRatios,v.aspectRatio)}</select></label>
          <label>时长（秒）<input type="number" value={v.duration} readOnly={stale} min="0" max="3600" step="any" onChange={e=>update({duration:e.target.value})}/></label>
        </div>
        {!model&&<small>可先保存草稿。生成前请在无限画布核对可用模型与规格。</small>}
        {!!model&&(Number(v.duration)<model.durationMin||Number(v.duration)>model.durationMax)&&<small>该模型支持 {model.durationMin}–{model.durationMax} 秒，请在生成前调整。</small>}
        <label>对白记录<textarea rows={2} maxLength={8000} value={v.dialogue} readOnly={stale} onChange={e=>update({dialogue:e.target.value})}/></label>
        <small>对白用于场记与审稿。需要角色开口时，请把原句写入提示词或上游文本。</small>
        <label>视频提示词<textarea rows={6} maxLength={20000} value={v.prompt} readOnly={stale} onChange={e=>update({prompt:e.target.value})}/></label>
        {error&&<p role="alert">{error}</p>}
        <div className="dw-row">
          <button className="dw-action" disabled={stale||!v.shotId.trim()} onClick={()=>{
            try{void commit({shots:[shotPayload(edit,shots)]});}
            catch(e){setError((e as Error).message);}
          }}>保存镜头</button>
          <button onClick={cancel}>取消</button>
          <small>仅保存到本集，不提交生成。</small>
        </div>
      </fieldset>
    </div>;
  }
  return <section className="dw-box ds-list">
    <div className="ds-heading">
      <div><h2>镜头表</h2><small>按连播顺序排列。调整顺序不会移动画布节点或改动生成依赖。</small></div>
      <button className="dw-action" disabled={locked||!!edit} onClick={()=>begin()}><Plus size={16}/>新增镜头</button>
    </div>
    {edit&&(!edit.id||!shots.some(s=>s.id===edit.id))&&editor()}
    {!edit&&error&&<p role="alert">{error}</p>}
    {!shots.length&&!edit&&<p>还没有视频镜头。可新增单镜，或通过「审稿与拆镜」批量写入。</p>}
    {shots.map((n,index)=>{
      const d=n.data, c=d.assetContext, shot=c?.shotId||d.label;
      const links=videoInputs(doc,n.id,localAssets);
      const dialogue=doc.drama?.dialogues.find(line=>line.nodeId===n.id)?.text;
      const reasons=doc.drama?.pending.find(p=>p.nodeId===n.id)?.reasons||[];
      const names=roles(n);
      const block=locked||!!edit;
      return <article key={n.id} className="ds-item" aria-label={shot}>
        <div className="ds-grid">
          <div className="ds-index"><strong>{String(index+1).padStart(2,'0')}</strong>
            <button aria-label={'上移 '+shot} disabled={block||index===0} onClick={()=>move(index,-1)}><ArrowUp size={15}/></button>
            <button aria-label={'下移 '+shot} disabled={block||index===shots.length-1} onClick={()=>move(index,1)}><ArrowDown size={15}/></button>
          </div>
          <div className="ds-shot">
            <div className="dw-row"><strong>{shot}</strong>{!c?.shotId&&<small>待编镜号</small>}
              <span>{d.duration} 秒</span><small>{d.model||'模型待指定'} · {d.resolution} · {d.aspectRatio}</small>
            </div>
            <small>场景 {c?.sceneId||'未登记'}　角色 {names.join('、')||'未登记'}</small>
            {dialogue&&<p className="ds-dialogue">{dialogue}</p>}
            <p className="ds-prompt">{d.prompt||'本节点提示词空白，请核对上游文本。'}</p>
            {!!links.length&&<div className="ds-links">{links.map(i=><span key={i.edgeId} title={i.asset?.id}>
              {VIDEO_INPUT_LABELS[i.slot]} · {i.asset?.name||'尚未就绪'} {i.asset?.sha256?.slice(0,8)}</span>)}</div>}
            {!!reasons.length&&<div className="ds-check"><strong>待复核</strong>　{reasons.join('。')}</div>}
          </div>
          <div className="dw-row ds-actions">
            <button disabled={block} onClick={()=>begin(n)}><Pencil size={14}/>编辑</button>
            <button disabled={working||!!edit} onClick={()=>onOpen(n.id)}><LocateFixed size={14}/>定位节点</button>
            {!!reasons.length&&<button disabled={block} onClick={()=>void commit({confirmReviewedNodeIds:[n.id]})}><Check size={14}/>已复核</button>}
          </div>
        </div>
        {edit?.id===n.id&&editor()}
      </article>;
    })}
  </section>;
}
