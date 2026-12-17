import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
import {randomUUID,createHash} from 'node:crypto';
import type {StudioEngine} from './studio-engine';
import type {AssetCatalog,CanvasDocument,StudioAsset} from '../src/desktop/canvas-model';
import {validateGraph} from '../src/desktop/canvas-model';
import {reconcileDrama} from '../src/desktop/drama-board';
const LIMIT=256*1024*1024;
// Assignment survives migration. Approval, sharing and foreign asset IDs do not.
function importedCatalog(source:AssetCatalog|undefined):AssetCatalog|undefined{
  if(source===undefined)return;
  if(!source||typeof source!=='object'||Array.isArray(source))throw Error('迁移包素材归属格式无效');
  const catalog:AssetCatalog={reviewStatus:source.reviewStatus==='rejected'?'rejected':'unreviewed',reuseAllowed:false};
  const valid=(s:unknown)=>typeof s==='string'&&s.length<=120&&!!s.trim()&&s===s.trim();
  for(const k of ['episodeId','sceneId','shotId','characterId','purpose'] as const){
    if(source[k]===undefined)continue;
    if(!valid(source[k]))throw Error('迁移包素材归属字段无效 '+k);
    catalog[k]=source[k];
  }
  if(source.characterIds!==undefined){
    if(!Array.isArray(source.characterIds)||source.characterIds.length>80||!source.characterIds.every(valid))throw Error('迁移包角色列表无效');
    catalog.characterIds=[...new Set(source.characterIds)];
  }
  return catalog;
}

function checkImportedAssignments(doc:CanvasDocument,assets:StudioAsset[]){
  const nodes=new Map(doc.nodes.map(node=>[node.id,node]));
  const byId=new Map(assets.map(asset=>[asset.id,asset]));
  if(byId.size!==assets.length)throw Error('迁移包素材 ID 重复');
  for(const node of doc.nodes){
    if(node.data.assetId&&!byId.has(node.data.assetId))throw Error('输入素材缺失');
    if(node.data.versions.some(v=>!byId.has(v.assetId)))throw Error('历史版本素材缺失');
  }
  if(!doc.drama)return;
  for(const edge of doc.edges){
    if(!['reference','first_frame','last_frame'].includes(edge.targetHandle||''))continue;
    const source=nodes.get(edge.source)!.data;
    const id=source.versions.find(v=>v.id===source.selectedVersion)?.assetId||source.assetId;
    const catalog=id?byId.get(id)?.catalog:undefined;
    if(!catalog)continue;
    const context=nodes.get(edge.target)!.data.assetContext;
    for(const k of ['episodeId','sceneId','shotId'] as const){
      if(catalog[k]&&catalog[k]!==context?.[k])throw Error('迁移包素材与镜头归属不符 '+k);
    }
    const roles=[context?.characterId,...(context?.characterIds||[])];
    if([catalog.characterId,...(catalog.characterIds||[])].some(role=>role&&!roles.includes(role)))throw Error('迁移包素材与镜头角色不符');
  }
}
export async function exportCanvas(engine:StudioEngine,id:string){
  const source=engine.store.get<CanvasDocument>('canvas',id);if(!source)throw Error('画布不存在');
  const doc=structuredClone(source);const used=new Set(doc.nodes.flatMap(n=>[n.data.assetId,...n.data.versions.map(v=>v.assetId)]).filter(Boolean) as string[]);
  const assets:StudioAsset[]=[],files:Record<string,Uint8Array>={};let size=0;
  for(const id of used){const source=engine.store.get<StudioAsset>('asset',id);if(!source)throw Error('存在缺失素材，无法生成完整迁移包');const asset=structuredClone(source);asset.origin={module:'canvas',projectId:doc.projectId};
    if(asset.url){const bytes=await engine.readUrl(asset.url);size+=bytes.length;if(size>LIMIT)throw Error('本次迁移素材超过256MB，请拆分画布或使用完整项目备份');files[`media/${asset.id}`]=bytes;asset.url=`media/${asset.id}`;}assets.push(asset);
  }
  for(const node of doc.nodes)delete node.data.origin;
  engine.upgradeFingerprints(doc,engine.store.assets());
  files['manifest.json']=strToU8(JSON.stringify({format:'canvdoai-canvas',version:1,doc,assets}));
  return zipSync(files,{level:0});
}
export async function importCanvas(engine:StudioEngine,bytes:Uint8Array){
  if(bytes.length>LIMIT+16*1024*1024)throw Error('迁移包超过大小限制');let total=0;
  const files=unzipSync(bytes,{filter:file=>{if(!/^(manifest\.json|media\/[A-Za-z0-9-]+)$/.test(file.name))throw Error('迁移包包含非法路径');total+=file.originalSize;if(total>LIMIT+16*1024*1024||file.originalSize>LIMIT)throw Error('迁移包解压尺寸超限');return true;}});
  if(!files['manifest.json']||files['manifest.json'].length>8*1024*1024)throw Error('缺少有效迁移清单');
  const manifest=JSON.parse(strFromU8(files['manifest.json']));if(manifest.format!=='canvdoai-canvas'||manifest.version!==1||!Array.isArray(manifest.assets)||manifest.assets.length>2000)throw Error('迁移包版本不支持');
  const error=validateGraph(manifest.doc,manifest.assets);if(error)throw Error(error);
  reconcileDrama(manifest.doc);
  engine.upgradeFingerprints(manifest.doc,manifest.assets);
  const doc=manifest.doc as CanvasDocument;doc.id=randomUUID();doc.projectId=`canvas-${doc.id}`;doc.name=String(doc.name||'导入画布')+'（导入）';doc.revision=0;
  const assets=manifest.assets as StudioAsset[];
  for(const old of assets){
    if(!old||typeof old.id!=='string'||!old.id||typeof old.name!=='string'||!['text','image','video','audio'].includes(old.kind))throw Error('迁移包素材信息无效');
    old.catalog=importedCatalog(old.catalog);
    if(old.kind==='text'){
      if(typeof old.text!=='string'||!old.text.trim())throw Error('迁移包文本素材为空');
    }else{
      const data=files[`media/${old.id}`];
      if(!data?.length)throw Error('迁移包素材缺失');
      if(createHash('sha256').update(data).digest('hex')!==old.sha256)throw Error('迁移包素材校验失败');
    }
  }
  checkImportedAssignments(doc,assets);
  const mapping=new Map<string,string>();
  for(const old of assets){
    const asset=await engine.addAsset({name:old.name,kind:old.kind,text:old.text,bytes:files[`media/${old.id}`],origin:{module:'canvas',projectId:doc.projectId}});
    if(old.catalog)engine.store.put('asset',asset.id,{...asset,catalog:old.catalog});
    mapping.set(old.id,asset.id);
  }
  for(const n of doc.nodes){delete n.data.origin;if(n.data.assetId){const id=mapping.get(n.data.assetId);if(!id)throw Error('输入素材缺失');n.data.assetId=id;}for(const v of n.data.versions){const id=mapping.get(v.assetId);if(!id)throw Error('历史版本素材缺失');v.assetId=id;}}
  return engine.store.saveCanvas(doc,0);
}
