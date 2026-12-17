// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {StudioEngine} from '../runtime/studio-engine';
import {exportCanvas,importCanvas} from '../runtime/studio-package';
import {newNode,type CanvasDocument,type StudioAsset} from '../src/desktop/canvas-model';
import {createWorkflowDocument} from '../src/desktop/workflow-templates';
import {boardView,patchDrama,orderedShots,type BoardPatch} from '../src/desktop/drama-board';
import {dramaPrompt} from '../runtime/drama-prompt';

const dirs:string[]=[],engines:StudioEngine[]=[];
afterEach(()=>{
  for(const e of engines.splice(0)){e.stop();e.store.close();}
  for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});
});
function draft(id='a',projectId='p'){
  return createWorkflowDocument({id,name:'案卷',projectId,templateId:'blank'});
}
function patch(doc:CanvasDocument,p:Partial<BoardPatch>,assets:StudioAsset[]=[]){
  return patchDrama(doc,{projectId:doc.projectId,canvasId:doc.id,expectedRevision:doc.revision,...p},assets);
}
function episode(doc=draft()){
  return patch(doc,{episode:{episodeId:'E001',script:'门开了。',hook:'来人'},shots:[
    {shotId:'S01',characterIds:['C01'],prompt:'室内',dialogue:'谁？',duration:5},
    {shotId:'S02',characterIds:['C01'],prompt:'门外',duration:4},
    {shotId:'S03',characterIds:['C02'],prompt:'街道',duration:3}
  ]});
}
function setup(){
  const dir=mkdtempSync(join(tmpdir(),'studio-drama-'));dirs.push(dir);
  const e=new StudioEngine(dir,{},()=>({origin:'',token:''}));engines.push(e);
  const project=e.store.createProject('夜景');
  const doc=e.store.saveCanvas(episode(draft(randomUUID(),project.id)),0);
  return {e,doc,store:e.store};
}
describe('剧集与无限画布',()=>{
  it('兼容旧项目，纳入剧集保留原节点，未绑定项目保持原样',()=>{
    const old=draft();old.nodes=[newNode('videoGenerate')];
    const doc=patch(old,{episode:{episodeId:'E001'}});
    expect(doc.nodes[0].id).toBe(old.nodes[0].id);
    expect(old.drama).toBeUndefined();
    expect(boardView('p',[old,episode(draft('b','other'))],[]).episodes).toHaveLength(1);
    expect(()=>boardView('other',[doc],[],doc.id)).toThrow();
    expect(()=>patch(doc,{projectId:'wrong'})).toThrow();
    expect(()=>patch(doc,{expectedRevision:3})).toThrow();
    expect(()=>patch(doc,{episode:{episodeId:'E002'}})).toThrow();
  });
  it('镜号与节点双校验，批次错误时原稿无改动，排序与布局独立',()=>{
    const doc=episode();const [a,b,c]=doc.nodes;
    expect(()=>patch(doc,{shots:[{shotId:'S04'},{shotId:'S01'}]})).toThrow();
    expect(doc.nodes).toHaveLength(3);
    expect(()=>patch(doc,{order:[a.id,b.id,b.id]})).toThrow();
    expect(()=>patch(doc,{shots:[{shotId:'S02',nodeId:a.id}]})).toThrow();
    const sorted=patch(doc,{order:[c.id,a.id,b.id]});
    sorted.nodes.reverse();
    expect(orderedShots(sorted).map(n=>n.id)).toEqual([c.id,a.id,b.id]);
    expect(boardView('p',[sorted],[],sorted.id).episodes[0]).toMatchObject({duration:12,shots:[{shotId:'S03'},{shotId:'S01',dialogue:'谁？'},{shotId:'S02'}]});
    expect(sorted.drama?.pending).toEqual([]);
  });
  it('对白局部修改只影响本镜及尾帧依赖，运行前复核，整稿更新覆盖本集',()=>{
    const {e,doc,store}=setup();
    const [a,b,c]=doc.nodes;
    const frame=newNode('videoLastFrame');doc.nodes.push(frame);
    doc.edges.push({id:'e1',source:a.id,target:frame.id,targetHandle:'input'},{id:'e2',source:frame.id,target:b.id,targetHandle:'first_frame'});
    const linked=store.saveCanvas(doc,doc.revision);
    const ok=patch(linked,{confirmReviewedNodeIds:[b.id]});
    const edited=store.saveCanvas(patch(ok,{shots:[{shotId:'S01',nodeId:a.id,dialogue:'谁在那？'}]}),linked.revision,true);
    expect(edited.drama?.pending.map(p=>p.nodeId)).toEqual([a.id,b.id]);
    expect(()=>e.run(edited.id,b.id,false,randomUUID())).toThrow(/复核/);
    expect(store.list('canvas-task')).toHaveLength(0);
    const clear=patch(edited,{confirmReviewedNodeIds:[a.id,b.id]});
    expect(clear.drama?.pending).toHaveLength(0);
    expect(patch(clear,{episode:{script:'新剧本'}}).drama?.pending.map(i=>i.nodeId)).toContain(c.id);
  });
  it('普通保存不能清除复核或更换镜号，移动位置不影响剪辑，新增节点追加且副本不抢镜号',()=>{
    const {store,doc}=setup();const [a]=doc.nodes;
    a.position.x+=20;const moved=store.saveCanvas(doc,1);expect(moved.drama?.pending).toEqual([]);
    moved.nodes[0].data.prompt='改稿';
    const edited=store.saveCanvas(moved,2);expect(edited.drama?.pending).toHaveLength(1);
    edited.drama!.pending=[];
    const copy=structuredClone(edited.nodes[0]);copy.id=randomUUID();edited.nodes.unshift(copy);
    const next=store.saveCanvas(edited,3);
    expect(next.drama?.pending).toHaveLength(1);
    expect(next.drama!.order.at(-1)).toBe(copy.id);
    expect(copy.data.assetContext?.shotId).toBeUndefined();
    next.nodes[1].data.assetContext!.shotId='S09';
    expect(()=>store.saveCanvas(next,4)).toThrow(/镜号/);
    expect(()=>store.saveCanvas(episode(draft('new',doc.projectId)),0)).toThrow(/已绑定/);
  });
  it('同角色已审素材批量引用可重复执行，拒绝拒审、跨项目、错误版本、串角色或混合模式',async()=>{
    const {e,store,doc}=setup();
    const [a,b,c]=doc.nodes;
    const asset=await e.addAsset({kind:'image',name:'角色',bytes:new Uint8Array([137,80,78,71]),origin:{projectId:doc.projectId,module:'import'}});
    const saved=store.updateAssetCatalog(asset.id,doc.projectId,{characterId:'C01',reviewStatus:'approved'});
    const bindings=[{nodeIds:[a.id,b.id],assetId:asset.id,sha256:asset.sha256!}];
    const bind=(x:CanvasDocument,data:StudioAsset)=>patch(x,{bindings},[data]);
    expect(()=>bind(doc,asset)).toThrow();
    expect(()=>bind(doc,{...saved,sha256:'wrong'})).toThrow();
    expect(()=>bind(doc,{...saved,origin:{module:'import',projectId:'other'}})).toThrow();
    expect(()=>patch(doc,{bindings:[{...bindings[0],nodeIds:[c.id]}]},[saved])).toThrow();
    const linked=store.saveCanvas(bind(doc,saved),doc.revision,true);
    expect(bind(linked,saved).edges).toHaveLength(2);
    const approved=store.saveCanvas(patch(linked,{confirmReviewedNodeIds:[a.id,b.id]}),linked.revision,true);
    store.updateAssetCatalog(asset.id,doc.projectId,{reviewStatus:'rejected'});
    await expect(e.prepareVideoRequest(doc.id,a.id)).rejects.toThrow(/素材中心/);
    expect(()=>e.run(approved.id,a.id,false,randomUUID())).toThrow(/素材中心/);
    expect(store.list('canvas-task')).toHaveLength(0);
    linked.edges[0].targetHandle='first_frame';
    expect(()=>bind(linked,saved)).toThrow(/混用/);
  });
  it('批注精确绑定版本，克隆与导入映射到新项目，批注可销项',async()=>{
    const {e,store,doc}=setup();const [n]=doc.nodes;
    const asset=await e.addAsset({kind:'video',name:'试片',bytes:Buffer.from('video'),origin:{projectId:doc.projectId,module:'canvas'}});
    n.data.versions=[{id:'v1',assetId:asset.id,createdAt:'',fingerprint:'fp'}];n.data.selectedVersion='v1';
    const saved=store.saveCanvas(doc,1);
    const note={nodeId:n.id,versionId:'v1',seconds:2.2,text:'门打开得太快'};
    expect(()=>patch(saved,{note:{...note,versionId:'other'}})).toThrow();
    expect(()=>patch(saved,{note:{...note,seconds:-1}})).toThrow();
    const marked=store.saveCanvas(patch(saved,{note}),2,true);
    const copy=store.cloneCanvas(doc.id,store.createProject('另一个项目').id,'复制');
    expect(copy.drama?.notes[0]).toMatchObject({nodeId:copy.nodes[0].id,versionId:copy.nodes[0].data.selectedVersion,text:note.text});
    vi.spyOn(e,'readUrl').mockResolvedValue(Buffer.from('video'));
    const imported=await importCanvas(e,Buffer.from(await exportCanvas(e,marked.id)));
    expect(imported.drama).toEqual(marked.drama);
    expect(patch(imported,{resolveNoteId:imported.drama!.notes[0].id}).drama?.notes[0].resolved).toBe(true);
  });
  it('独立审稿只调用文本模型，快节奏只在选用时引入，返回不改稿',async()=>{
    const {doc,e}=setup();
    expect(dramaPrompt(doc,'plan')).not.toContain('前 3 秒');
    const fast=patch(doc,{episode:{pace:'fast'}});
    expect(dramaPrompt(fast,'review')).toContain('前 3 秒');
    e.configure({textModel:'draft',chatBase:'https://example.invalid',chatKey:'test'});
    const request=vi.spyOn(e,'request').mockResolvedValue({choices:[{message:{content:'第一场建议'}}]});
    expect(await e.draftDrama(fast,'review')).toMatchObject({model:'draft',text:'第一场建议'});
    expect(request.mock.calls.map(c=>c[2])).toEqual(['/chat/completions']);
    expect(e.store.get<CanvasDocument>('canvas',doc.id)?.revision).toBe(1);
  });
});
