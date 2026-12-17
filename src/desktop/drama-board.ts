import {newNode,type CanvasDocument,type CanvasNode,type StudioAsset,topologicalOrder} from './canvas-model';
import {videoInputs,attachVideoInput} from './video-inputs';
import profile from './drama-profile.json';

export {profile};
export interface Episode {
  episodeId:string; season?:string; event?:string; hook?:string; ending?:string; emotion?:string;
  payoff?:string; foreshadow?:string; brief?:string; script?:string; pace?:'story'|'fast'; sourceSha256?:string;
}
export interface DramaBoard {
  profileVersion:string;
  episode:Episode;
  order:string[];
  dialogues:{nodeId:string;text:string}[];
  notes:{id:string;nodeId:string;versionId:string;seconds:number;text:string;resolved:boolean}[];
  pending:{nodeId:string;reasons:string[]}[];
}
export interface ShotPatch {
  nodeId?:string; shotId:string; sceneId?:string; characterIds?:string[]; dialogue?:string; prompt?:string;
  duration?:number; model?:string; resolution?:string; aspectRatio?:string;
}
export interface BoardPatch {
  projectId:string;canvasId:string;expectedRevision:number;episode?:Partial<Episode>;shots?:ShotPatch[];order?:string[];
  bindings?:{nodeIds:string[];assetId:string;sha256:string}[];
  note?:Omit<DramaBoard['notes'][number],'id'|'resolved'>;resolveNoteId?:string;confirmReviewedNodeIds?:string[];
}
const episodeLimits={episodeId:80,season:80,event:2000,hook:2000,ending:2000,emotion:2000,payoff:2000,foreshadow:2000,brief:8000,script:120000,pace:10,sourceSha256:64};
function checkKeys(value:unknown,keys:string[]){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error('短剧数据包含未知字段或格式不正确');
}
function checkText(s:unknown,max:number,field:string,required=false):asserts s is string{
  if(typeof s!=='string'||s.length>max||(required&&(!s.trim()||s.trim()!==s)))throw Error(field+' 格式不正确或超过 '+max+' 字符');
}
function checkList(list:unknown,max=300):asserts list is string[]{
  if(!Array.isArray(list)||list.length>max||new Set(list).size!==list.length)throw Error('列表格式不正确、重复或超出数量限制');
  for(const item of list)checkText(item,160,'标识',true);
}
function checkEpisode(e:Episode){
  checkKeys(e,Object.keys(episodeLimits));
  for(const key of Object.keys(e) as (keyof Episode)[])checkText(e[key],episodeLimits[key],key);
  checkText(e.episodeId,80,'集号 episodeId',true);
  if(e.pace!==undefined&&!['story','fast'].includes(e.pace))throw Error('请指定剧情或快节奏模式');
  if(e.sourceSha256!==undefined&&!/^[a-f0-9]{64}$/.test(e.sourceSha256))throw Error('源文件 SHA-256 格式无效');
}
const isVideo=(node:CanvasNode)=>node.data.kind==='videoGenerate';
export function orderedShots(doc:CanvasDocument):CanvasNode[]{
  const videos=doc.nodes.filter(isVideo);
  const map=new Map(videos.map(node=>[node.id,node]));
  const sorted:CanvasNode[]=[];
  for(const id of doc.drama?.order||[]){
    const node=map.get(id); if(node){sorted.push(node);map.delete(id);}
  }
  return sorted.concat([...map.values()]);
}
function checkOrder(order:string[],videos:CanvasNode[]){
  checkList(order);
  if(order.length!==videos.length||videos.some(node=>!order.includes(node.id)))throw Error('排序须完整列出本集全部视频节点 ID');
}
function newBoard(episode:Episode):DramaBoard{
  return {episode,profileVersion:profile.version,order:[],dialogues:[],notes:[],pending:[]};
}
function reason(board:DramaBoard,nodeId:string,text:string){
  let entry=board.pending.find(p=>p.nodeId===nodeId);
  if(!entry){entry={nodeId,reasons:[]};board.pending.push(entry);}
  if(!entry.reasons.includes(text))entry.reasons.push(text);
}
function checkNote(doc:CanvasDocument,n:DramaBoard['notes'][number]){
  checkKeys(n,['nodeId','versionId','seconds','text','id','resolved']);
  checkText(n.id,160,'批注 ID',true);checkText(n.text,500,'批注',true);
  checkText(n.versionId,160,'批注版本',true);
  const node=doc.nodes.find(node=>node.id===n.nodeId&&isVideo(node));
  if(!node?.data.versions.some(v=>v.id===n.versionId))throw Error('批注必须绑定本镜头已有的视频版本');
  if(!Number.isFinite(n.seconds)||n.seconds<0||n.seconds>86400||typeof n.resolved!=='boolean')throw Error('批注时间或状态不正确');
}
function checkBoard(doc:CanvasDocument,board:DramaBoard){
  checkKeys(board,['profileVersion','episode','order','dialogues','notes','pending']);
  if(board.profileVersion!==profile.version)throw Error('本机缺少此剧集的规则版本，请先匹配版本');
  checkEpisode(board.episode);checkOrder(board.order,doc.nodes.filter(isVideo));
  if(![board.notes,board.dialogues,board.pending].every(Array.isArray)||board.notes.length>1000)throw Error('镜头记录格式不正确或批注超过 1000 条');
  checkList(board.notes.map(n=>n.id),1000);
  for(const item of board.notes)checkNote(doc,item);
  for(const list of [board.dialogues,board.pending]){
    checkList(list.map(item=>item.nodeId));
    if(list.some(item=>!board.order.includes(item.nodeId)))throw Error('镜头记录未匹配视频节点');
  }
  for(const item of board.dialogues)checkText(item.text,8000,'对白');
  for(const item of board.pending)checkList(item.reasons,20);
}
function inputSignature(doc:CanvasDocument,node:CanvasNode){
  const {kind,prompt,assetId,model,size,duration,resolution,aspectRatio,seed,generateAudio,assetContext}=node.data;
  const edges=doc.edges.filter(e=>e.target===node.id).map(e=>[e.source,e.targetHandle]);
  return JSON.stringify([kind,prompt,assetId,model,size,duration,resolution,aspectRatio,seed,generateAudio,assetContext,edges]);
}
// A move on the infinite canvas is not an edit to the cut. Only actual input dependencies propagate.
function trackChanges(doc:CanvasDocument,old:CanvasDocument,board:DramaBoard){
  const changed=new Set<string>(),before=new Map(old.nodes.map(n=>[n.id,n])),after=new Map(doc.nodes.map(n=>[n.id,n]));
  const beforeEpisode=old.drama?.episode;
  const scriptChanged=beforeEpisode&&(['script','sourceSha256'] as const).some(key=>beforeEpisode[key]!==board.episode[key]);
  for(const id of topologicalOrder(doc)){
    const node=after.get(id)!,prev=before.get(id);
    const fromUpstream=doc.edges.some(e=>e.target===id&&changed.has(e.source));
    const own=prev&&inputSignature(old,prev)!==inputSignature(doc,node);
    const versionChanged=!!prev?.data.selectedVersion&&prev.data.selectedVersion!==node.data.selectedVersion;
    const dialogueChanged=(old.drama?.dialogues.find(v=>v.nodeId===id)?.text||'')!==(board.dialogues.find(v=>v.nodeId===id)?.text||'');
    if(own||fromUpstream||versionChanged||dialogueChanged)changed.add(id);
    if(!prev||!isVideo(node))continue;
    if(scriptChanged)reason(board,id,'剧本来源或正文已变更，请核对本镜是否受影响');
    if(dialogueChanged)reason(board,id,'对白变更，请核对提示词、口型、配音和字幕');
    if(own)reason(board,id,'镜头内容、参数或素材已变更');
    if(fromUpstream)reason(board,id,'上游输入或采用版本变更，请核对衔接');
  }
}
// All save paths, including edits on the ordinary canvas, go through the same reconciliation.
export function reconcileDrama(doc:CanvasDocument,old?:CanvasDocument,viaBoard=false){
  if(!doc.drama&&!old?.drama)return;
  if(old&&!viaBoard)doc.drama=structuredClone(old.drama);
  const b=doc.drama;if(!b)return;
  if(!old)checkBoard(doc,b);
  const shots=orderedShots(doc);
  b.order=shots.map(n=>n.id);
  b.dialogues=b.dialogues.filter(d=>b.order.includes(d.nodeId));
  b.pending=b.pending.filter(p=>b.order.includes(p.nodeId));
  b.notes=b.notes.filter(n=>b.order.includes(n.nodeId));
  const used=new Set<string>();
  const existing=new Set(old?.nodes.map(n=>n.id));
  for(const node of [...shots].sort((a,b)=>Number(existing.has(b.id))-Number(existing.has(a.id)))){
    const c=node.data.assetContext??={};
    const originalId=old?.drama&&old.nodes.find(n=>n.id===node.id)?.data.assetContext?.shotId;
    if(originalId&&originalId!==c.shotId)throw Error('已登记的镜号不能改写，请在镜头表核对 '+originalId);
    if(c.episodeId&&c.episodeId!==b.episode.episodeId)throw Error('镜头所属集与当前集不一致，请检查 '+node.data.label);
    c.episodeId=b.episode.episodeId;
    if(c.shotId&&used.has(c.shotId)){
      if(existing.has(node.id)||viaBoard||!old)throw Error('本集镜号重复 '+c.shotId);
      delete c.shotId;
    }
    if(c.shotId){checkText(c.shotId,160,'镜号',true);used.add(c.shotId);}
    if(c.sceneId!==undefined)checkText(c.sceneId,160,'场景');
    if(c.characterId!==undefined)checkText(c.characterId,160,'角色');
    if(c.characterIds)checkList(c.characterIds,80);
  }
  if(old?.drama)trackChanges(doc,old,b);
  if(doc.nodes.length>300)throw Error('本画布超过 300 个节点，请分集处理');
  checkBoard(doc,b);
}
export function patchDrama(source:CanvasDocument,patch:BoardPatch,assets:StudioAsset[]=[]){
  checkKeys(patch,['projectId','canvasId','expectedRevision','episode','shots','order','note','resolveNoteId','confirmReviewedNodeIds','bindings']);
  if(patch.projectId!==source.projectId||patch.canvasId!==source.id)throw Error('画布不属于当前项目');
  if(patch.expectedRevision!==source.revision)throw Error('画布已在另一窗口更新，请刷新后再修改');
  let doc=structuredClone(source);
  if(patch.episode!==undefined)checkKeys(patch.episode,Object.keys(episodeLimits));
  const episode={...doc.drama?.episode,...patch.episode} as Episode;
  checkEpisode(episode);
  if(doc.drama&&doc.drama.episode.episodeId!==episode.episodeId)throw Error('已绑定的集号不能改写，请新建单集');
  const b=doc.drama??=newBoard(episode); b.episode=episode;
  if(patch.confirmReviewedNodeIds!==undefined){
    checkList(patch.confirmReviewedNodeIds);
    if(patch.confirmReviewedNodeIds.some(id=>!b.pending.some(p=>p.nodeId===id)))throw Error('仅能确认当前待复核的镜头');
    b.pending=b.pending.filter(p=>!patch.confirmReviewedNodeIds!.includes(p.nodeId));
  }
  if(patch.shots!==undefined){
    if(!Array.isArray(patch.shots)||patch.shots.length>300)throw Error('每次最多写入 300 镜');
    const seen=new Set<string>(),ids=new Set<string>();
    const x=Math.max(0,...doc.nodes.map(n=>n.position.x+420));
    let added=0;
    for(const s of patch.shots){
      checkKeys(s,['nodeId','shotId','sceneId','characterIds','dialogue','prompt','duration','model','resolution','aspectRatio']);
      checkText(s.shotId,160,'镜号',true);
      if(seen.has(s.shotId))throw Error('重复镜号 '+s.shotId);
      seen.add(s.shotId);
      let node:CanvasNode;
      if(s.nodeId!==undefined){
        checkText(s.nodeId,160,'节点 ID',true);
        const found=doc.nodes.find(n=>n.id===s.nodeId&&isVideo(n));
        if(!found||ids.has(found.id))throw Error('视频节点不存在或被重复指定');
        if(found.data.assetContext?.shotId&&found.data.assetContext.shotId!==s.shotId)throw Error('节点与原有镜号不符，请先读回');
        node=found;ids.add(node.id);
      }else{
        if(doc.nodes.some(n=>isVideo(n)&&n.data.assetContext?.shotId===s.shotId))throw Error('镜号已存在，更新请给出原 nodeId');
        node=newNode('videoGenerate');node.data.label='镜头 '+s.shotId;
        node.position={x:x+added%4*420,y:80+Math.floor(added/4)*430};added++;
        doc.nodes.push(node);
      }
      const d=node.data,c=d.assetContext??={};c.shotId=s.shotId;
      if(s.sceneId!==undefined){checkText(s.sceneId,160,'场景');c.sceneId=s.sceneId;}
      if(s.characterIds!==undefined){checkList(s.characterIds,80);delete c.characterId;c.characterIds=s.characterIds;}
      for(const k of ['model','resolution','aspectRatio','prompt'] as const){
        const value=s[k];if(value===undefined)continue;
        checkText(value,k==='prompt'?20000:160,k,k==='resolution'||k==='aspectRatio');d[k]=value;
      }
      if(s.duration!==undefined){
        if(!Number.isFinite(s.duration)||s.duration<=0||s.duration>3600)throw Error('单镜时长无效');
        d.duration=s.duration;
      }
      if(s.dialogue!==undefined){
        checkText(s.dialogue,8000,'对白');
        b.dialogues=b.dialogues.filter(item=>item.nodeId!==node.id);
        if(s.dialogue)b.dialogues.push({nodeId:node.id,text:s.dialogue});
      }
    }
  }
  if(patch.order!==undefined){checkOrder(patch.order,doc.nodes.filter(isVideo));b.order=patch.order;}
  if(patch.bindings!==undefined){
    if(!Array.isArray(patch.bindings)||patch.bindings.length>80)throw Error('角色绑定数量不正确');
    for(const binding of patch.bindings){
      checkKeys(binding,['nodeIds','assetId','sha256']);checkList(binding.nodeIds);
      const a=assets.find(a=>a.id===binding.assetId&&a.origin.projectId===doc.projectId&&a.libraryScope!=='shared');
      const role=a?.catalog?.characterId;
      if(!role||!a?.sha256||a.sha256!==binding.sha256||a.catalog?.reviewStatus!=='approved'||!['image','audio'].includes(a.kind))
        throw Error('请核对项目、角色、审核状态和素材版本');
      if(!binding.nodeIds.length)throw Error('请选择要挂载的镜头');
      for(const id of binding.nodeIds){
        const shot=doc.nodes.find(n=>n.id===id&&isVideo(n)),c=shot?.data.assetContext;
        if(!shot||![c?.characterId,...(c?.characterIds||[])].includes(role))throw Error('目标镜头未包含角色 '+role);
        const current=videoInputs(doc,id,assets);
        if(current.some(v=>v.slot!=='reference'))throw Error('首尾帧与多参考模式不能混用，请先核对镜头 '+c?.shotId);
        if(current.some(v=>v.slot==='reference'&&v.asset?.id===a.id))continue;
        if(current.some(v=>v.asset?.catalog?.characterId===role&&v.asset.kind===a.kind&&v.asset.catalog.purpose===a.catalog?.purpose))
          throw Error('已有同角色同用途的其他版本，请在节点内核对后替换');
        doc=attachVideoInput(doc,id,'reference',a,assets);
      }
    }
  }
  if(patch.note!==undefined){
    checkKeys(patch.note,['nodeId','versionId','seconds','text']);
    const note={...patch.note,id:crypto.randomUUID(),resolved:false};checkNote(doc,note);
    if(doc.nodes.find(n=>n.id===note.nodeId)?.data.selectedVersion!==note.versionId)throw Error('采用版本已变更，请重新定位');
    b.notes.push(note);
  }
  if(patch.resolveNoteId!==undefined){
    const note=b.notes.find(n=>n.id===patch.resolveNoteId&&!n.resolved);
    if(!note)throw Error('找不到未处理批注');note.resolved=true;
  }
  reconcileDrama(doc,source,true);
  return doc;
}
export function assertReviewed(doc:CanvasDocument,order:string[]){
  const pending=doc.drama?.pending.filter(p=>order.includes(p.nodeId));
  if(pending?.length)throw Error('请先在短剧工作台复核 '+pending.map(p=>doc.nodes.find(n=>n.id===p.nodeId)?.data.assetContext?.shotId||p.nodeId).join('、'));
}
export function boardView(projectId:string,canvases:CanvasDocument[],assets:StudioAsset[],canvasId?:string){
  const docs=canvases.filter(c=>c.projectId===projectId&&(!canvasId||c.id===canvasId));
  if(!projectId||canvasId&&!docs.length)throw Error('当前项目下找不到画布');
  const episodes=docs.map(doc=>{
    const b=doc.drama;
    const shots=orderedShots(doc).map(n=>{
      const d=n.data,c=d.assetContext;
      const selected=d.versions.find(v=>v.id===d.selectedVersion);
      return {nodeId:n.id,shotId:c?.shotId,sceneId:c?.sceneId,characterIds:[...new Set([...(c?.characterIds||[]),...(c?.characterId?[c.characterId]:[])])],
        duration:d.duration,versionId:selected?.id,assetId:selected?.assetId,pending:b?.pending.find(p=>p.nodeId===n.id)?.reasons||[],
        ...(canvasId?{dialogue:b?.dialogues.find(item=>item.nodeId===n.id)?.text||'',prompt:d.prompt,model:d.model,resolution:d.resolution,aspectRatio:d.aspectRatio,
          inputs:videoInputs(doc,n.id,assets.filter(a=>a.origin.projectId===projectId)).map(i=>({slot:i.slot,sourceId:i.sourceId,assetId:i.asset?.id,sha256:i.asset?.sha256,kind:i.asset?.kind,review:i.asset?.catalog?.reviewStatus}))}:{})};
    });
    return {canvasId:doc.id,revision:doc.revision,name:doc.name,profileVersion:b?.profileVersion,episode:b?(canvasId?b.episode:{...b.episode,script:undefined}):null,shots,
      duration:shots.reduce((t,s)=>t+(s.duration||0),0),openNotes:b?.notes.filter(n=>!n.resolved).length||0,...(canvasId?{notes:b?.notes||[]}:{})};
  });
  return {projectId,profile,episodes};
}
