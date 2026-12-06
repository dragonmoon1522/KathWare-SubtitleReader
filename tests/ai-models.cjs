const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../Extension/shared/kwsr.recognition.js'),'utf8');
const api=()=>{const context={window:{},Date};vm.runInNewContext(source,context);return context.window.KathWareRecognition};
const image='data:image/png;base64,YQ==';
const compatibleModels={models:[
  {name:'models/gemini-3.5-flash-lite',displayName:'Gemini Flash-Lite',supportedGenerationMethods:['generateContent']},
  {name:'models/gemini-3.8-flash',displayName:'Gemini Flash',supportedGenerationMethods:['generateContent']},
  {name:'models/gemini-embedding-001',supportedGenerationMethods:['embedContent']},
  {name:'models/gemini-3.8-flash-tts',supportedGenerationMethods:['generateContent']}
]};
test('old manual identifiers migrate to automatic selection',()=>{
  const engine=api();assert.equal(engine.settings({model:'Gemini'}).model,'auto');
  assert.equal(engine.settings({model:'models/gemini-3.5-flash-lite'}).model,'auto');
  assert.equal(engine.settings({model:'models/gemini-3.5-flash-lite',modelSelectionVersion:2}).model,'gemini-3.5-flash-lite');
  assert.equal(engine.settings({top:80,bottom:100}).regionMode,'auto');
});
test('provider and key alone select a compatible fast model and cache the catalogue',async()=>{
  const engine=api(),requests=[];
  const fetcher=async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>options.method==='POST'?{candidates:[{content:{parts:[{text:'{"isSubtitle":true,"text":"Hola."}'}]}}]}:compatibleModels}};
  assert.equal(await engine.readAI(image,{consent:true},'test-key',null,fetcher),'Hola.');
  assert.equal(await engine.readAI(image,{consent:true},'test-key',null,fetcher),'Hola.');
  assert.equal(requests.length,3);assert.equal(requests[0].options.method,undefined);
  assert.match(requests[1].url,/models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(JSON.parse(requests[1].options.body).contents[0].role,'user');
  const models=await engine.listModels('gemini','test-key',null,fetcher);
  assert.deepEqual(Array.from(models,item=>item.id),['gemini-3.5-flash-lite','gemini-3.8-flash']);
});
test('automatic mode does not silently upgrade to a premium model',async()=>{
  const engine=api();const fetcher=async()=>({ok:true,json:async()=>({models:[{name:'models/gemini-4-carbon',supportedGenerationMethods:['generateContent']}]})});
  await assert.rejects(engine.readAI(image,{consent:true},'key',null,fetcher),/Opciones avanzadas/);
});
test('HTTP 400 request errors are distinguished from invalid keys and quota errors',async()=>{
  const engine=api(),config={consent:true,modelSelectionVersion:2,model:'gemini-3.5-flash-lite'};
  const fail=(status,error)=>async()=>({ok:false,status,json:async()=>({error})});
  await assert.rejects(engine.readAI(image,config,'test-key',null,fail(400,{status:'INVALID_ARGUMENT',message:'Unknown parameter: test-key'})),error=>{
    assert.equal(error.status,400);assert.equal(error.fatal,true);assert.match(error.message,/parámetros/);assert.ok(!error.message.includes('test-key'));return true;
  });
  await assert.rejects(engine.readAI(image,config,'key',null,fail(400,{message:'API key not valid.',details:[{reason:'API_KEY_INVALID'}]})),/API key no fue aceptada/);
  await assert.rejects(engine.readAI(image,config,'key',null,fail(429,{status:'RESOURCE_EXHAUSTED',message:'Quota exceeded'})),error=>{assert.equal(error.fatal,false);assert.match(error.message,/límite/);return true});
});
test('a denied catalogue lookup can use the fast default without changing the key',async()=>{
  const engine=api(),calls=[];const fetcher=async(url,options)=>{
    calls.push({url,options});return options.method==='POST'?{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"isSubtitle":false,"text":""}'}]}}]})}:{ok:false,status:403,json:async()=>({error:{status:'PERMISSION_DENIED'}})};
  };
  assert.equal(await engine.readAI(image,{consent:true},'same-key',null,fetcher),'');
  assert.equal(calls[1].options.headers['x-goog-api-key'],'same-key');
});
test('explicit model choices normalize provider prefixes and retain the same credential',async()=>{
  const engine=api();let request;
  await engine.readAI(image,{consent:true,modelSelectionVersion:2,model:'models/gemini-3.8-flash'},'same-key',null,async(url,options)=>{
    request={url,options};return{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"isSubtitle":true,"text":"Hola."}'}]}}]})};
  });
  assert.ok(!request.url.includes('%2F'));assert.equal(request.options.headers['x-goog-api-key'],'same-key');
});
test('automatic subtitle detection finds groups anywhere and follows motion while ignoring a static logo',()=>{
  const tracker=api().createSubtitleTracker();
  const line=(text,x0,y0,x1,y1)=>({text,confidence:95,bbox:{x0,y0,x1,y1}});
  const data=lines=>({blocks:[{paragraphs:[{lines}]}]});
  const logo=line('CANAL',10,5,75,25);
  assert.equal(tracker.pick(data([logo,line('Primera frase arriba.',180,65,460,95)]),640,360),'Primera frase arriba.');
  assert.equal(tracker.pick(data([logo,line('Texto que se mueve.',50,200,350,230)]),640,360),'Texto que se mueve.');
  assert.equal(tracker.pick(data([logo,line('Texto que se mueve.',100,140,400,170)]),640,360),'Texto que se mueve.');
  tracker.reset();assert.equal(tracker.pick(data([logo]),640,360),'');
});
test('two subtitle rows are read as one group',()=>{
  const tracker=api().createSubtitleTracker();
  const lines=[{text:'Una frase que sigue',confidence:96,bbox:{x0:130,y0:260,x1:510,y1:285}},
    {text:'en la segunda línea.',confidence:96,bbox:{x0:145,y0:292,x1:495,y1:317}}];
  assert.equal(tracker.pick({lines},640,360),'Una frase que sigue en la segunda línea.');
});
test('static multi-line logos are not treated as changing subtitles',()=>{
  const tracker=api().createSubtitleTracker();
  const lines=[{text:'CANAL',confidence:99,bbox:{x0:260,y0:10,x1:380,y1:30}},
    {text:'FIJO',confidence:99,bbox:{x0:275,y0:37,x1:365,y1:57}}];
  for(let i=0;i<8;i++)assert.equal(tracker.pick({lines},640,360),'');
});
