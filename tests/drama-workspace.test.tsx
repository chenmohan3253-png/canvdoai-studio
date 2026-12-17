import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {render,fireEvent,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {useState} from 'react';
import DramaWorkspace,{DramaOverview} from '../src/desktop/DramaWorkspace';
import {patchDrama} from '../src/desktop/drama-board';
import {createWorkflowDocument} from '../src/desktop/workflow-templates';
import {studioApi} from '../src/desktop/studio-client';
import type {CanvasDocument} from '../src/desktop/canvas-model';
vi.mock('../src/desktop/studio-client',()=>({studioApi:vi.fn()}));
const api=vi.mocked(studioApi);
beforeEach(()=>{api.mockReset();});
afterEach(()=>vi.restoreAllMocks());
function blank(){return createWorkflowDocument({id:'a',name:'旧画布',projectId:'p',templateId:'blank'});}
function Page({initial=blank()}:{initial?:CanvasDocument}){
  const [doc,setDoc]=useState(initial);
  return <DramaWorkspace doc={doc} onSave={setDoc} assets={[]} locked={false} models={[{id:'test',name:'本地样例',resolutions:['720p'],aspectRatios:['16:9'],capabilities:['text_to_video'],durationMax:10,durationMin:4}]} onBack={()=>{}} onGraph={()=>{}}/>;
}
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
it('首次绑定剧集并按本机模型目录批量设置镜头，预览不触发接口',async()=>{
  let doc=blank();
  api.mockImplementation(async(path,body)=>{
    if(path!=='/drama')throw Error('不应调用其他接口');
    doc=patchDrama(doc,body as any);
    doc.revision++;
    return doc;
  });
  render(<Page/>);
  fireEvent.change(screen.getByLabelText('集号'),{target:{value:'E001'}});
  click('确认绑定集号');
  await screen.findByText('分集剧本');
  click('审稿与拆镜');
  click('填入示例');
  fireEvent.change(screen.getByLabelText('仅为未指定模型的新镜头批量设置'),{target:{value:'test'}});
  click('检查与预览');
  expect(api).toHaveBeenCalledTimes(1);
  click('写入 1 镜');
  await screen.findByText('已保存到本机 · 修订 2');
  expect(doc.nodes.map(n=>n.data)).toMatchObject([{model:'test',resolution:'720p',aspectRatio:'16:9'}]);
  click('镜头表');
  expect(screen.getByText('S01')).toBeVisible();
  expect(api).toHaveBeenCalledTimes(2);
});
it('全剧页隔离项目，新增单集只写指定项目',async()=>{
  const other=patchDrama(blank(),{canvasId:'a',projectId:'p',expectedRevision:0,episode:{episodeId:'E002'}});
  api.mockResolvedValue({id:'x'});
  render(<MemoryRouter><DramaOverview projectId="p2" canvases={[other]}/></MemoryRouter>);
  expect(screen.queryByText('旧画布')).toBeNull();
  fireEvent.change(screen.getByLabelText('新集号'),{target:{value:'E001'}});
  click('新建单集');
  await waitFor(()=>expect(api).toHaveBeenCalledWith('/canvas/create',expect.objectContaining({projectId:'p2',episode:{episodeId:'E001',pace:'story'}})));
});
it('文本模型需确认，遇到远端更新保留未保存剧本且禁止覆盖',async()=>{
  const doc=patchDrama(blank(),{canvasId:'a',projectId:'p',expectedRevision:0,episode:{episodeId:'E001',script:'原稿'}});
  const props={assets:[],locked:false,onSave:vi.fn(),onGraph:vi.fn(),onBack:vi.fn()};
  const {rerender}=render(<DramaWorkspace doc={doc} {...props}/>);
  vi.spyOn(window,'confirm').mockReturnValue(false);
  click('审稿与拆镜');click('AI 拆镜');click('AI 审稿');click('剧本卡');
  fireEvent.change(screen.getByDisplayValue('原稿'),{target:{value:'本地草稿'}});
  rerender(<DramaWorkspace doc={{...doc,revision:2}} {...props}/>);
  expect(screen.getByDisplayValue('本地草稿')).toBeVisible();
  expect(screen.getByRole('button',{name:'保存剧本卡'})).toBeDisabled();
  expect(api).not.toHaveBeenCalled();
});
