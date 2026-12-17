// Offline Electron test for the compiled renderer & local server. Isolated userData, no production keys.
const {app,BrowserWindow}=require('electron');
const {join,resolve}=require('node:path');
const {mkdtempSync,writeFileSync,mkdirSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {randomUUID}=require('node:crypto');
const {strict:assert}=require('node:assert');
const dir=mkdtempSync(join(tmpdir(),'canvdoai-drama-ui-'));
const root=resolve(__dirname,'..'),proof=join(root,'docs','validation');
app.setPath('userData',dir);
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
async function check(){
  const {startLocalServer}=require('../build/server.cjs');
  const token=randomUUID();
  const local=await startLocalServer({dataDir:dir,rendererDir:join(root,'dist'),token,config:{}});
  const win=new BrowserWindow({show:false,width:1440,height:940,webPreferences:{offscreen:true,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  const contents=win.webContents;
  const calls=[];
  contents.session.webRequest.onBeforeSendHeaders((req,cb)=>{
    if(!req.url.startsWith(local.origin+'/'))return cb({cancel:true});
    calls.push(req.method+' '+new URL(req.url).pathname);
    req.requestHeaders['x-canvdoai-session']=token;
    cb({requestHeaders:req.requestHeaders});
  });
  const evalUI=js=>contents.executeJavaScript(js);
  async function until(js){
    for(let i=0;i<100;i++){if(await evalUI(js))return;await sleep(70);}
    throw Error('Missing '+js+' in '+(await evalUI('document.body.innerText')).slice(-700));
  }
  const button=t=>'[...document.querySelectorAll("button")].find(b=>b.offsetWidth&&!b.disabled&&b.textContent.trim()==='+JSON.stringify(t)+')';
  async function click(t){await until('!!'+button(t));await evalUI(button(t)+'.click()');await sleep(125);}
  async function type(selector,text){
    const el='document.querySelector('+JSON.stringify(selector)+')';
    await until('!!'+el);
    await evalUI('(el=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(text)+');el.dispatchEvent(new Event("input",{bubbles:true}))})('+el+')');
    await sleep(80);
  }
  async function capture(name){
    await sleep(450);contents.invalidate();await sleep(200);
    const image=await contents.capturePage();
    assert.ok(!image.isEmpty());
    writeFileSync(join(proof,name+'.png'),image.resize({width:1100}).toPNG());
    assert.equal(await evalUI('document.documentElement.scrollWidth>innerWidth+1'),false,'horizontal overflow');
  }
  try{
    mkdirSync(proof,{recursive:true});
    await win.loadURL(local.origin+'/canvas');
    await type('[aria-label="新项目名称"]','迷雾手记');
    await click('新建项目');
    await type('[aria-label="新集号"]','E001');
    await type('[aria-label="单集标题"]','没有寄出的信');
    await click('新建单集');
    await until('!!document.querySelector(".dw-title")');
    await type('.dw-box textarea[maxlength="120000"]','海风吹开信封，林安停在雨棚下。无人应答。');
    await type('.dw-box textarea[maxlength="2000"]','林安认出了失联多年的字迹。');
    await click('保存剧本卡');
    await until('document.body.innerText.includes("修订 2")');
    await capture('drama-script');
    await click('审稿与拆镜');
    await type('[aria-label="镜头数组"]',JSON.stringify([
      {shotId:'S01',sceneId:'雨棚',prompt:'信封一角滑落。镜头从檐下雨滴移向信纸上的字迹。',duration:4},
      {shotId:'S02',sceneId:'雨棚',characterIds:['C01'],dialogue:'等等。',prompt:'中景。林安接住信纸，抬头说“等等。”',duration:6}
    ]));
    await click('检查与预览');await click('写入 2 镜');
    await until('document.body.innerText.includes("修订 3")');
    await click('镜头表');await until('document.querySelector(".ds-item")?.offsetWidth>0');await capture('drama-shots');
    await evalUI('document.querySelector("[aria-label=\\"上移 S02\\"]").click()');
    await until('document.querySelector(".ds-item")?.getAttribute("aria-label")==="S02"');
    await click('连播审片');await until('document.body.innerText.includes("连播已暂停")');
    await click('镜头表');await click('定位节点');
    await until('!!document.querySelector(".studio-node.selected")');
    await click('短剧工作台');await click('全剧总览');
    await until('!!document.querySelector(".dw-episode")');await capture('drama-overview');
    const state=await evalUI('fetch("/api/studio/state").then(r=>r.json())');
    assert.equal(state.canvases.length,1);
    const doc=state.canvases[0];
    assert.equal(doc.drama.order[0],doc.nodes[1].id);
    assert.equal(state.tasks.length,0);
    await win.loadURL(local.origin+'/pricing');
    await type('[aria-label="搜索模型"]','wan-3.0-k');
    await until('document.querySelector(".price-detail h2")?.textContent==="wan-3.0-k"');
    await type('.price-calculator label:nth-child(2) input','1.1');
    await until('document.querySelector(".pricing-table")?.innerText.includes("请核价")');
    assert.ok(await evalUI('document.querySelector(".pricing-table").innerText.includes("¥2.88")'));
    await capture('pricing-wan');
    assert.ok(!calls.some(c=>c.includes('/studio/run')||c.includes('/drama/draft')));
    console.log('Desktop drama UI passed: create, edit, preview, batch insert, reorder, missing clip, node focus, overview. Zero generation requests.');
  }finally{win.destroy();local.close();}
}
app.whenReady().then(check).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1);});
