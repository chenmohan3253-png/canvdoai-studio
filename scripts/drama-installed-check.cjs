// Read-only smoke check for a running installation. Do not log scripts, IDs, credentials or media URLs.
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const dir=process.argv[2];
if(!dir)throw Error('Provide installed resources/mcp directory.');
const child=spawn(join(dir,'node.exe'),[join(dir,'mcp-stdio.cjs')],{windowsHide:true,stdio:['pipe','pipe','pipe']});
const rl=createInterface({input:child.stdout});
let id=0;
function rpc(method,params){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Local MCP did not respond')),10000);
    rl.once('line',line=>{
      clearTimeout(timer);
      const obj=JSON.parse(line);
      if(obj.error||obj.result?.isError)reject(Error('Read failed: '+method+' '+(params.name||'')));
      else resolve(obj.result);
    });
    child.stdin.write(JSON.stringify({id:++id,method,params,jsonrpc:'2.0'})+'\n');
  });
}
async function read(name,args){
  return JSON.parse((await rpc('tools/call',{name,arguments:args})).content[0].text);
}
async function run(){
  const hello=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'studio-local-read',version:'1'}});
  const names=(await rpc('tools/list',{})).tools.map(t=>t.name);
  assert.ok(['get_drama_board','update_drama_board','prepare_canvas_video_request'].every(t=>names.includes(t)));
  const projects=(await read('list_projects',{})).projects;
  let count=0,registered=0,versions=new Set();
  for(const p of projects){
    const group=await read('get_drama_board',{projectId:p.id});
    assert.equal(group.projectId,p.id);
    assert.equal(group.episodes.length,p.canvasCount);
    versions.add(group.profile.version);
    for(const e of group.episodes){
      const single=await read('get_drama_board',{projectId:p.id,canvasId:e.canvasId});
      assert.equal(single.episodes.length,1);
      assert.equal(single.episodes[0].revision,e.revision);
      count++;if(e.episode)registered++;
    }
  }
  console.log(JSON.stringify({installed:hello.serverInfo.version,tools:names.length,profile:[...versions],projects:projects.length,readCanvases:count,registered,writeRequests:0}));
}
run().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>{rl.close();child.stdin.end();child.kill();});
