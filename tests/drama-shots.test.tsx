import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {describe,expect,it,vi} from 'vitest';
import {newNode,type CanvasDocument,type StudioAsset} from '../src/desktop/canvas-model';
import {profile} from '../src/desktop/drama-board';
import DramaShots from '../src/desktop/DramaShots';

function fixture(){
  const a=newNode('videoGenerate'),b=newNode('videoGenerate'),input=newNode('imageInput');
  a.data.assetContext={shotId:'S01',characterId:'C01'};
  b.data.assetContext={shotId:'S02'};
  input.data.assetId='portrait';
  const doc:CanvasDocument={id:'canvas',name:'test',projectId:'p1',revision:2,nodes:[a,input,b],updatedAt:'',
    edges:[{id:'image',source:input.id,target:a.id,targetHandle:'reference'}],
    drama:{profileVersion:profile.version,order:[b.id,a.id],episode:{episodeId:'E001'},notes:[],
      dialogues:[{nodeId:a.id,text:'停步'}],pending:[{nodeId:a.id,reasons:['检查口型']}]},
  };
  const assets:StudioAsset[]=[{id:'portrait',kind:'image',createdAt:'',name:'角色正面',origin:{module:'import',projectId:'p1'}}];
  const onPatch=vi.fn().mockResolvedValue(undefined);
  return {doc,assets,onPatch,onOpen:vi.fn(),disabled:false,onDirty:vi.fn()};
}
function row(name:string){return within(screen.getByRole('article',{name}));}

describe('单集镜头表',()=>{
  it('独立排序并仅提交完整视频节点 ID',async()=>{
    const p=fixture();
    render(<DramaShots {...p}/>);
    expect(screen.getByRole('button',{name:'上移 S02'})).toBeDisabled();
    expect(row('S01').getByText(/角色正面/)).toBeInTheDocument();
    expect(row('S01').getByText(/检查口型/)).toBeInTheDocument();
    fireEvent.click(row('S01').getByText('定位节点'));
    expect(p.onOpen).toHaveBeenCalledWith(p.doc.nodes[0].id);
    fireEvent.click(screen.getByRole('button',{name:'上移 S01'}));
    expect(p.onPatch).toHaveBeenCalledWith({order:[p.doc.nodes[0].id,p.doc.nodes[2].id]});
    await waitFor(()=>expect(row('S01').getByText('已复核')).toBeEnabled());
    fireEvent.click(row('S01').getByText('已复核'));
    await waitFor(()=>expect(p.onPatch).toHaveBeenLastCalledWith({confirmReviewedNodeIds:[p.doc.nodes[0].id]}));
  });

  it('编辑对白只写变动字段，失败保留原稿，遇到其他窗口写入时阻止覆盖',async()=>{
    const p=fixture();
    p.onPatch.mockRejectedValueOnce(new Error('写入冲突'));
    const view=render(<DramaShots {...p}/>);
    fireEvent.click(row('S01').getByText('编辑'));
    expect(screen.getByLabelText('镜号')).toHaveAttribute('readonly');
    fireEvent.change(screen.getByLabelText('对白记录'),{target:{value:'站住'}});
    fireEvent.click(screen.getByText('保存镜头'));
    expect(await screen.findByText('写入冲突')).toBeInTheDocument();
    expect(p.onPatch).toHaveBeenCalledWith({shots:[{nodeId:p.doc.nodes[0].id,shotId:'S01',dialogue:'站住'}]});
    expect(p.onDirty).toHaveBeenCalledWith(true);
    view.rerender(<DramaShots {...p} doc={{...p.doc,revision:3}}/>);
    expect(screen.getByLabelText('对白记录')).toHaveValue('站住');
    expect(screen.getByText('保存镜头')).toBeDisabled();
    fireEvent.click(screen.getByText('取消'));
    expect(p.onDirty).toHaveBeenLastCalledWith(false);
  });

  it('新增自动避开重复镜号，允许无模型草稿，隔离其他项目素材',async()=>{
    const p=fixture();
    p.assets[0].origin.projectId='another';
    render(<DramaShots {...p}/>);
    expect(screen.queryByText(/角色正面/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('新增镜头'));
    expect(screen.getByLabelText('镜号')).toHaveValue('S03');
    fireEvent.change(screen.getByLabelText('出场角色 ID'),{target:{value:'C01，C01'}});
    fireEvent.click(screen.getByText('保存镜头'));
    expect(p.onPatch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('出场角色 ID'),{target:{value:'C01，C02'}});
    fireEvent.click(screen.getByText('保存镜头'));
    await waitFor(()=>expect(screen.queryByText('保存镜头')).not.toBeInTheDocument());
    expect(p.onPatch).toHaveBeenCalledWith({shots:[{shotId:'S03',duration:5,resolution:'480p',aspectRatio:'9:16',characterIds:['C01','C02']}]});
  });
});
