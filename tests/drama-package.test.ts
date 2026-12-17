// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {strFromU8,strToU8,zipSync,unzipSync} from 'fflate';
import {StudioEngine} from '../runtime/studio-engine';
import {exportCanvas,importCanvas} from '../runtime/studio-package';
import {patchDrama} from '../src/desktop/drama-board';
import {newNode,type CanvasDocument,type StudioAsset} from '../src/desktop/canvas-model';

const engines:StudioEngine[]=[];
function studio(){
  const dir=mkdtempSync(join(tmpdir(),'canvdoai-package-drama-'));
  const e=new StudioEngine(dir,{},()=>({origin:'http://127.0.0.1:1',token:'not-used'}));
  engines.push(e);return e;
}
afterEach(()=>{
  for(const e of engines.splice(0)){
    e.store.close();
    if(dirname(e.directory)!==tmpdir()||!basename(e.directory).startsWith('canvdoai-package-drama-'))throw Error('Unsafe cleanup');
    rmSync(e.directory,{recursive:true,force:true});
  }
});
const assignment={episodeId:'E001',sceneId:'A01',shotId:'S01',characterId:'C01',purpose:'定妆'};
async function fixture(){
  const e=studio(),projectId=e.store.createProject('源项目').id;
  const bytes=Buffer.from([137,80,78,71]);
  const ref=await e.addAsset({kind:'image',name:'定妆',bytes,origin:{projectId,module:'import'}});
  e.store.updateAssetCatalog(ref.id,projectId,{...assignment,reviewStatus:'approved',reuseAllowed:true,rightsNote:'仅限原项目授权'});
  const input=newNode('imageInput'),shot=newNode('videoGenerate');
  input.data.assetId=ref.id;
  shot.data.assetContext={episodeId:'E001',sceneId:'A01',shotId:'S01',characterIds:['C01']};
  const draft:CanvasDocument={projectId,id:'board',name:'片场',nodes:[input,shot],edges:[{id:'link',source:input.id,target:shot.id,targetHandle:'reference'}],updatedAt:'',revision:0};
  e.store.saveCanvas(patchDrama(draft,{projectId,canvasId:draft.id,expectedRevision:0,episode:{episodeId:'E001'}}),0);
  vi.spyOn(e,'readUrl').mockResolvedValue(bytes);
  const files=unzipSync(await exportCanvas(e,draft.id));
  const manifest=JSON.parse(strFromU8(files['manifest.json']));
  const pack=()=>zipSync({...files,'manifest.json':strToU8(JSON.stringify(manifest))});
  return {ref,pack,manifest};
}
describe('短剧素材迁移',()=>{
  it('自动切换到新项目并保留角色、集场镜和用途，重新核对授权后可用',async()=>{
    const {ref,pack,manifest}=await fixture(),e=studio();
    manifest.assets[0].catalog.sourceAssetId='foreign';
    manifest.assets[0].catalog.sourceSha256='d'.repeat(64);
    const imported=await importCanvas(e,pack());
    const id=imported.nodes[0].data.assetId!;
    const asset=e.store.get<StudioAsset>('asset',id)!;
    expect(id).not.toBe(ref.id);
    expect(asset.origin.projectId).toBe(imported.projectId);
    expect(asset.sha256).toBe(ref.sha256);
    expect(asset.catalog).toEqual({...assignment,reviewStatus:'unreviewed',reuseAllowed:false});
    expect(()=>e.store.assertDramaReferences(imported,imported.drama!.order)).toThrow(/审核/);
    e.store.updateAssetCatalog(id,imported.projectId,{reviewStatus:'approved'});
    expect(()=>e.store.assertDramaReferences(imported,imported.drama!.order)).not.toThrow();
    expect(()=>e.store.promoteAsset(id,imported.projectId)).toThrow();
    imported.nodes[1].data.assetContext!.characterIds=['C02'];
    expect(()=>e.store.saveCanvas(imported,imported.revision)).toThrow(/角色/);
  });
  it('不允许通过导入解除退回状态',async()=>{
    const {manifest,pack}=await fixture(),e=studio();
    manifest.assets[0].catalog.reviewStatus='rejected';
    const imported=await importCanvas(e,pack());
    expect(e.store.assets()[0].catalog?.reviewStatus).toBe('rejected');
    expect(()=>e.store.assertDramaReferences(imported,imported.drama!.order)).toThrow(/审核/);
  });
  it('在写入前拒绝串镜、串角色、错误元数据和重复素材 ID',async()=>{
    const {manifest,pack}=await fixture(),e=studio();
    for(const patch of [{sceneId:'A02'},{characterId:'C02'},{characterId:8},{characterIds:['C01','C02']}]){
      manifest.assets[0].catalog={...assignment,...patch};
      await expect(importCanvas(e,pack())).rejects.toThrow(/归属|角色/);
    }
    manifest.assets[0].catalog=assignment;manifest.assets.push(manifest.assets[0]);
    await expect(importCanvas(e,pack())).rejects.toThrow(/重复/);
    expect(e.store.assets()).toHaveLength(0);expect(e.store.projects()).toHaveLength(0);
  });
});
