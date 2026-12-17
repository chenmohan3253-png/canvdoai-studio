import type {VideoProviderModel} from '../video-studio/types';
import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,Clapperboard,Plus,Film,BookOpen,UsersRound,ListVideo} from 'lucide-react';
import {type CanvasDocument,type StudioAsset} from './canvas-model';
import {studioApi} from './studio-client';
import {profile,orderedShots,patchDrama,type Episode,type ShotPatch} from './drama-board';
import {videoInputs} from './video-inputs';
import DramaReviewPlayer from './DramaReviewPlayer';
import DramaShots from './DramaShots';
import './drama-workspace.css';

const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const message=(e:unknown)=>e instanceof Error?e.message:'操作未完成';
type Patch=(patch:Record<string,unknown>)=>Promise<void>;
export function DramaOverview({projectId,canvases}:{projectId:string;canvases:CanvasDocument[]}){
  const navigate=useNavigate();
  const [id,setId]=useState(''),[name,setName]=useState(''),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
  const docs=canvases.filter(d=>d.projectId===projectId&&d.drama).sort((a,b)=>compare(a.drama!.episode.episodeId,b.drama!.episode.episodeId));
  const shots=docs.flatMap(orderedShots);
  async function create(){
    if(busy||!id.trim())return;
    setBusy(true);
    try{
      const doc=await studioApi<CanvasDocument>('/canvas/create',{name:name.trim()||id.trim(),templateId:'blank',projectId,episode:{episodeId:id.trim(),pace:'story'}});
      navigate('/canvas/'+doc.id+'?drama=1');
    }catch(e){setErr(message(e));}finally{setBusy(false);}
  }
  return <section className="dw dw-overview">
    <div className="dw-row"><div><small className="dw-tag">SERIES　/　{docs.length} 集 · {shots.length} 镜</small><h2>全剧总览</h2></div>
      <div className="dw-row"><input aria-label="新集号" value={id} maxLength={80} onChange={e=>setId(e.target.value)} placeholder="集号 · E001"/>
        <input aria-label="单集标题" value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="单集标题（选填）"/>
        <button className="dw-action" disabled={busy||!id.trim()} onClick={create}><Plus size={16}/>新建单集</button></div>
    </div>
    {err&&<p role="alert">{err}</p>}
    {!docs.length?<p>每集独立使用一张无限画布。已有画布可从「短剧工作台」绑定集号，沿用现有节点与素材。</p>:
      <div className="dw-grid">{docs.map(doc=>{
        const b=doc.drama!,list=orderedShots(doc),count=list.filter(n=>n.data.selectedVersion).length;
        return <button className="dw-episode" key={doc.id} onClick={()=>navigate('/canvas/'+doc.id+'?drama=1')}>
          <small>{b.episode.season} {b.episode.episodeId} <ArrowUpRight size={15}/></small><strong>{doc.name}</strong>
          <span>{b.episode.event||'待补本集事件'}</span>
          <progress value={count} max={list.length||1}/>
          <span>已选片 {count}/{list.length}　待复核 {b.pending.length}　批注 {b.notes.filter(n=>!n.resolved).length}</span>
        </button>;
      })}</div>}
  </section>;
}
const fields=[['event','核心事件'],['hook','开场钩子'],['emotion','情绪变化'],['payoff','本集兑现'],['foreshadow','伏笔与回收'],['ending','结尾悬念']] as const;
function ScriptEditor({doc,disabled,onPatch,onDirty}:{doc:CanvasDocument;disabled:boolean;onPatch:Patch;onDirty:(v:boolean)=>void}){
  const [draft,setDraft]=useState<{value:Partial<Episode>;revision:number}>();
  const ep=draft?.value||doc.drama?.episode||{};
  const stale=draft&&draft.revision!==doc.revision;
  function update(p:Partial<Episode>){
    setDraft({value:{...ep,...p},revision:draft?.revision??doc.revision});onDirty(true);
  }
  function reset(){setDraft(undefined);onDirty(false);}
  async function save(){
    if(stale)return;
    try{await onPatch({episode:ep});reset();}catch{/* preserve edits */}
  }
  return <div className="dw-cols">
    <div className="dw-box">
      <h2>{doc.drama?'分集剧本':'将本画布纳入全剧总览'}</h2>
      <fieldset disabled={disabled}>
        <div className="dw-pair">
          <label>集号<input value={ep.episodeId||''} disabled={!!doc.drama} onChange={e=>update({episodeId:e.target.value})} maxLength={80} placeholder="E001"/></label>
          <label>季 / 篇章<input value={ep.season||''} onChange={e=>update({season:e.target.value})} maxLength={80} placeholder="第一季"/></label>
        </div>
        <label>创作简报<textarea rows={2} value={ep.brief||''} onChange={e=>update({brief:e.target.value})} maxLength={8000} placeholder={profile.briefFields.join(' · ')}/></label>
        <div className="dw-pair">{fields.map(([key,name])=><label key={key}>{name}<textarea rows={2} value={ep[key]||''} maxLength={2000} onChange={e=>update({[key]:e.target.value})}/></label>)}</div>
        <label>剧本正文　{ep.script?.length||0} 字<textarea rows={10} maxLength={120000} value={ep.script||''} onChange={e=>update({script:e.target.value})} placeholder="粘贴剧本，保存后可按本集内容审稿、拆镜。"/></label>
        {ep.sourceSha256&&<small>外部原稿 SHA-256　{ep.sourceSha256}</small>}
        {stale&&<p role="alert">其他窗口已更新本集。请先复制要保留的修改，再载入最新内容。</p>}
        <div className="dw-row"><button className="dw-action" disabled={!draft||!ep.episodeId?.trim()||!!stale} onClick={save}>{doc.drama?'保存剧本卡':'确认绑定集号'}</button>
          {draft&&<button onClick={reset}>放弃编辑并载入最新内容</button>}</div>
      </fieldset>
    </div>
    <aside className="dw-box">
      <small className="dw-tag">OURUI　/　{profile.version}</small><h2>编剧复核</h2>
      <select disabled={disabled} aria-label="节奏" value={ep.pace||'story'} onChange={e=>update({pace:e.target.value as Episode['pace']})}>
        <option value="story">剧情优先</option><option value="fast">快节奏短剧</option>
      </select>
      {ep.pace==='fast'&&<ul>{profile.fastPace.map(line=><li key={line}>{line}</li>)}</ul>}
      <ol>{profile.review.map(line=><li key={line}>{line}</li>)}</ol>
      <p>正文或原稿版本更新后会提醒逐镜核对。只改一处对白时，可直接在镜头表编辑。</p>
    </aside>
  </div>;
}

export function parseDraft(text:string,doc:CanvasDocument){
  const list=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')) as ShotPatch[];
  if(!Array.isArray(list)||!list.length)throw Error('请提供非空 JSON 镜头数组');
  const prev=orderedShots(doc);
  const shots=list.map(s=>{
    if(!s||typeof s.shotId!=='string')throw Error('每镜须包含 shotId');
    const old=prev.find(n=>n.data.assetContext?.shotId===s.shotId);
    if(s.nodeId!==undefined&&s.nodeId!==old?.id)throw Error('镜号与本集节点不匹配');
    return old?{...s,nodeId:old.id}:s;
  });
  patchDrama(doc,{projectId:doc.projectId,canvasId:doc.id,expectedRevision:doc.revision,shots});
  return shots;
}

function Planner({doc,models=[],disabled,onPatch,onDirty}:{doc:CanvasDocument;models?:VideoProviderModel[];disabled:boolean;onPatch:Patch;onDirty:(v:boolean)=>void}){
  const [preset,setPreset]=useState({model:'',resolution:'',aspectRatio:''});
  const model=models.find(m=>m.id===preset.model);
  function check(){
    try{
      const list=parseDraft(source,doc).map(s=>s.nodeId||s.model||!model?s:{...preset,...s});
      if(doc.nodes.length+list.filter(s=>!s.nodeId).length>300)throw Error('加入后超过本画布 300 个节点上限');
      for(const s of list){
        const m=models.find(item=>item.id===s.model);
        if(m&&((s.duration!==undefined&&(s.duration<m.durationMin||s.duration>m.durationMax))||
          (s.resolution&&!m.resolutions.includes(s.resolution))||(s.aspectRatio&&!m.aspectRatios.includes(s.aspectRatio))))
          throw Error(s.shotId+' 的时长、分辨率或画幅超出所选模型目录，请修改草稿');
      }
      setPreview(list);setRevision(doc.revision);setError('');
    }catch(e){setPreview(undefined);setError(message(e));}
  }
  const [source,setSource]=useState(''),[revision,setRevision]=useState<number>(),[review,setReview]=useState(''),[error,setError]=useState('');
  const [preview,setPreview]=useState<ShotPatch[]>(),[working,setWorking]=useState(false);
  const stale=revision!==undefined&&revision!==doc.revision;
  function change(text:string,rev=revision??doc.revision){setSource(text);setRevision(text?rev:undefined);setPreview(undefined);onDirty(!!text);}
  async function draft(action:'review'|'plan'){
    if(action==='plan'&&source&&!window.confirm('重新拆镜会替换当前未导入的草稿，继续吗？'))return;
    if(!window.confirm('将本集剧本卡和镜头文本发送给已配置的文本模型，可能计费。确认调用一次吗？'))return;
    setWorking(true);setError('');
    try{
      const res=await studioApi<{text:string;revision:number;model:string}>('/drama/draft',{action,projectId:doc.projectId,canvasId:doc.id,expectedRevision:doc.revision,confirmCost:true});
      if(action==='review')setReview(res.model+' · 修订 '+res.revision+'\n'+res.text);else change(res.text,res.revision);
    }catch(e){setError(message(e));}finally{setWorking(false);}
  }
  async function commit(){
    if(!preview||stale)return;
    try{await onPatch({shots:preview});change('');setError('');}catch{/* parent shows reason */}
  }
  return <div className="dw-cols"><div className="dw-box">
    <h2>批量拆镜</h2><p>读取已保存的剧本，或粘贴公司 Skill 生成的镜头数组。先检查，再写入。新镜追加到片尾，同镜号更新提供的字段，未列出的镜头保留。</p>
    <fieldset disabled={working||disabled}>
      <div className="dw-row"><button disabled={!doc.drama?.episode.script?.trim()} onClick={()=>draft('plan')}>AI 拆镜</button><button onClick={()=>{if(!source)change(JSON.stringify([{shotId:'S01',sceneId:'A01',characterIds:['C01'],dialogue:'等等。',duration:5,prompt:'中景缓推，C01 停下脚步，回头说“等等。”'}],null,2));}} disabled={!!source}>填入示例</button></div>
      <textarea aria-label="镜头数组" rows={11} value={source} placeholder="粘贴 JSON 数组，或点击 AI 拆镜" onChange={e=>change(e.target.value)}/>
      <label>仅为未指定模型的新镜头批量设置
        <select value={preset.model} onChange={e=>{
          const m=models.find(item=>item.id===e.target.value);
          setPreset({model:m?.id||'',resolution:m?.resolutions[0]||'',aspectRatio:m?.aspectRatios[0]||''});setPreview(undefined);
        }}><option value="">保留草稿设置</option>{models.map(m=><option key={m.id} value={m.id}>{m.name||m.id}</option>)}</select>
      </label>
      {model&&<div className="dw-pair">{(['resolution','aspectRatio'] as const).map(k=><label key={k}>{k==='resolution'?'分辨率':'画幅'}
        <select value={preset[k]} onChange={e=>{setPreset({...preset,[k]:e.target.value});setPreview(undefined);}}>
          {(k==='resolution'?model.resolutions:model.aspectRatios).map(v=><option key={v}>{v}</option>)}
        </select></label>)}</div>}
      {stale&&<p role="alert">剧集版本已变动。请核对镜号与内容，再按当前版本预览。</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="dw-row"><button disabled={!source.trim()} onClick={check}>检查与预览</button>
        {source&&<button onClick={()=>{change('');setError('');}}>清空草稿</button>}</div>
      {preview&&!stale&&<><ul>{preview.map(s=><li key={s.shotId}>{s.nodeId?'修改':'新增'}　{s.shotId}　{s.duration?String(s.duration)+' 秒':''}　{s.prompt?.slice(0,85)}</li>)}</ul>
        <button className="dw-action" onClick={commit}>写入 {preview.length} 镜</button></>}
    </fieldset>
  </div><aside className="dw-box"><h2>独立审稿</h2><p>另开一次文本请求检查逻辑、节奏和人物动机。意见仅作参考，本页离开前请复制需要保留的内容。</p>
    <button disabled={working||disabled||!doc.drama?.episode.script?.trim()} onClick={()=>draft('review')}>AI 审稿</button>
    {working&&<p role="status">等待文本模型返回…</p>}<p className="dw-pre">{review}</p></aside></div>;
}

function Characters({doc,assets,onPatch,disabled}:{doc:CanvasDocument;assets:StudioAsset[];onPatch:Patch;disabled:boolean}){
  const shots=orderedShots(doc);
  const actors=[...new Set(shots.flatMap(n=>[n.data.assetContext?.characterId,...(n.data.assetContext?.characterIds||[])].filter(Boolean) as string[]))].sort(compare);
  return <section className="dw-box"><h2>角色与参考版本</h2>
    <p>在镜头表填写角色 ID，在素材中心标注相同角色并审核通过。可将同一版本的定妆、服装或声音挂到适用镜头。首尾帧模式请单独处理。</p>
    {!actors.length&&<p>本集尚未登记出场角色。</p>}
    {actors.map(role=>{
      const list=shots.filter(n=>[n.data.assetContext?.characterId,...(n.data.assetContext?.characterIds||[])].includes(role));
      const items=assets.filter(a=>a.libraryScope!=='shared'&&a.catalog?.characterId===role&&a.catalog.reviewStatus==='approved'&&a.sha256&&['audio','image'].includes(a.kind));
      return <article className="dw-role" key={role}><h3>{role}　·　{list.length} 镜</h3>
        {!items.length&&<p>暂无匹配的已审图像或音频。</p>}
        <div className="dw-grid">{items.map(a=>{
          const targets=list.filter(n=>{
            const c=n.data.assetContext;
            return (['episodeId','shotId','sceneId'] as const).every(k=>!a.catalog?.[k]||a.catalog[k]===c?.[k])&&
              !videoInputs(doc,n.id,assets).some(i=>i.slot!=='reference'||i.asset?.id===a.id);
          });
          return <div key={a.id} className="dw-ref">
            {a.kind==='image'?<img alt={a.name} src={a.url}/>:<audio controls src={a.url} preload="none"/>}
            <strong>{a.name}</strong><small>{a.catalog?.purpose||a.kind} · {a.sha256?.slice(0,12)}</small>
            <button disabled={disabled||!targets.length} onClick={()=>{
              if(window.confirm('确认挂载到 '+targets.map(n=>n.data.assetContext?.shotId||n.data.label).join('、')+'？将保留已有版本，不调用生成。'))
                void onPatch({bindings:[{assetId:a.id,sha256:a.sha256,nodeIds:targets.map(n=>n.id)}]}).catch(()=>{});
            }}>挂载到 {targets.length} 镜</button></div>;
        })}</div></article>;
    })}
  </section>;
}

const tabs=[['剧本卡',BookOpen],['审稿与拆镜',Clapperboard],['镜头表',ListVideo],['角色素材',UsersRound],['连播审片',Film]] as const;
export default function DramaWorkspace({doc,assets,models,locked,onSave,onGraph,onBack}:{models?:VideoProviderModel[];doc:CanvasDocument;assets:StudioAsset[];locked:boolean;onSave:(doc:CanvasDocument)=>void;onGraph:(nodeId?:string)=>void;onBack:()=>void}){
  const [tab,setTab]=useState(0),[working,setWorking]=useState(false),[status,setStatus]=useState(''),[err,setErr]=useState('');
  const [scriptDirty,setScriptDirty]=useState(false),[draftDirty,setDraftDirty]=useState(false);
  const writing=useRef(false);
  const b=doc.drama,shots=orderedShots(doc),disabled=locked||working;
  const [shotDirty,setShotDirty]=useState(false);
  const [noteDirty,setNoteDirty]=useState(false);
  const dirty=scriptDirty||draftDirty||shotDirty||noteDirty;
  useEffect(()=>{
    const handler=(e:BeforeUnloadEvent)=>{if(dirty)e.preventDefault();};
    const navigate=(e:MouseEvent)=>{
      if(!dirty||!(e.target instanceof Element)||!e.target.closest('.shell-sidebar a')||e.ctrlKey||e.metaKey||e.shiftKey)return;
      if(!window.confirm('有未保存的内容，确认放弃并离开吗？')){e.preventDefault();e.stopPropagation();}
    };
    window.addEventListener('beforeunload',handler);document.addEventListener('click',navigate,true);
    return()=>{window.removeEventListener('beforeunload',handler);document.removeEventListener('click',navigate,true);};
  },[dirty]);
  const leave=()=>!dirty||window.confirm('有未保存的内容，确认放弃并离开吗？');
  const patch:Patch=async payload=>{
    if(disabled||writing.current)throw Error('正在写入或运行任务');
    writing.current=true;setWorking(true);setStatus('');setErr('');
    try{
      const result=await studioApi<CanvasDocument>('/drama',{...payload,projectId:doc.projectId,canvasId:doc.id,expectedRevision:doc.revision});
      onSave(result);setStatus('已保存到本机 · 修订 '+result.revision);
    }catch(e){setErr(message(e));throw e;}finally{writing.current=false;setWorking(false);}
  };
  return <section className="desk-page dw">
    <div className="dw-row"><button disabled={working} onClick={()=>{if(leave())onBack();}}><ArrowLeft size={16}/>全剧总览</button>
      <small className="dw-tag">OURUI　/　{profile.version}　·　修订 {doc.revision}</small>
      <button disabled={working} onClick={()=>{if(leave())onGraph();}}>打开无限画布<ArrowUpRight size={16}/></button></div>
    <div className="dw-title"><div><small>{b?.episode.episodeId||'未绑定剧集'}</small><h1>{doc.name}</h1></div>
      <div className="dw-metrics">{[[shots.length,'镜头'],[Number(shots.reduce((v,n)=>v+n.data.duration,0).toFixed(2)),'计划秒数'],[shots.filter(n=>n.data.selectedVersion).length,'已选片'],[b?.pending.length||0,'待复核'],[b?.notes.filter(n=>!n.resolved).length||0,'未结批注']].map(([v,k])=><span key={k}><b>{v}</b>{k}</span>)}</div></div>
    <nav className="dw-row">{tabs.map(([label,Icon],i)=><button key={label} aria-pressed={tab===i} disabled={!b&&i>0} onClick={()=>{if(i!==tab&&noteDirty&&!window.confirm('这条批注尚未保存，确认放弃吗？'))return;if(i!==tab)setNoteDirty(false);setTab(i);}}><Icon size={16}/>{label}</button>)}</nav>
    {locked?<p>画布正在运行，暂时只读。</p>:err?<p role="alert">{err}</p>:<p role="status">{shotDirty?'镜头表有未保存修改，请先保存或取消编辑。':scriptDirty?'剧本卡有未保存修改，请先保存再执行其他操作。':status||'写入剧集和挂载素材不会触发视频生成。'}</p>}
    <div hidden={tab!==0}><ScriptEditor doc={doc} onPatch={patch} disabled={disabled||shotDirty} onDirty={setScriptDirty}/></div>
    {b&&<>
      <div hidden={tab!==1}><Planner doc={doc} models={models} disabled={disabled||scriptDirty||shotDirty} onPatch={patch} onDirty={setDraftDirty}/></div>
      <div hidden={tab!==2}><DramaShots doc={doc} models={models} onDirty={setShotDirty} assets={assets} disabled={disabled||scriptDirty} onPatch={patch} onOpen={id=>{if(leave())onGraph(id);}}/></div>
      {tab===3&&<Characters doc={doc} assets={assets} disabled={disabled||scriptDirty||shotDirty} onPatch={patch}/>}
      {tab===4&&<div className="dw-cols"><DramaReviewPlayer onDirty={setNoteDirty} key={doc.id} shots={shots} assets={assets} disabled={disabled||scriptDirty||shotDirty} pendingIds={b.pending.map(p=>p.nodeId)} onNote={(nodeId,versionId,seconds,text)=>patch({note:{nodeId,versionId,seconds,text}})}/>
        <aside className="dw-box"><h2>镜内批注</h2>{!b.notes.length&&<p>选片后可在播放位置记录修改意见。</p>}
          {[...b.notes].reverse().map(n=>{
            const shot=shots.find(s=>s.id===n.nodeId);
            return <article className="dw-role" key={n.id}><small>{shot?.data.assetContext?.shotId||shot?.data.label} · {n.seconds.toFixed(2)} 秒 · 版本 {n.versionId.slice(0,8)} {n.versionId!==shot?.data.selectedVersion?'（历史）':''}</small><p>{n.text}</p>
              <button onClick={()=>{if(leave())onGraph(n.nodeId);}}>定位镜头</button>{n.resolved?'　已处理':<button disabled={disabled||scriptDirty||shotDirty} onClick={()=>void patch({resolveNoteId:n.id}).catch(()=>{})}>标为已处理</button>}</article>;
          })}</aside></div>}
    </>}
  </section>;
}
