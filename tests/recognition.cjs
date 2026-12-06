const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function fixture({capture,recognize}={}){
  let now=10000, requestCount=0;
  const context={window:{document:{visibilityState:'visible'}},AbortController,
    Date:{now:()=>now},setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Extension/shared/kwsr.recognition.js'),'utf8'),context);
  const api=context.window.KathWareRecognition,spoken=[],statuses=[];
  const video={currentTime:10,paused:false,ended:false,seeking:false,currentSrc:'video-one',playbackRate:1};
  const app={state:{extensionActiva:true,effectiveFuente:'ocr',modoNarradorGlobal:'lector',currentVideo:video},
    voice:{shouldReadNow:()=>true,leerTextoAccesible:text=>spoken.push(text)}};
  let frame='frame-1',result='Una frase.';
  const reader=api.create(app,{capture:capture||(async()=>frame),
    recognize:recognize||(async()=>{requestCount++;return result}),status:text=>statuses.push(text)});
  return{api,app,reader,video,spoken,statuses,advance(ms){now+=ms;video.currentTime+=ms/1000},frame(value){frame=value},result(value){result=value},calls:()=>requestCount};
}
test('OCR excludes low confidence, controls, numerical overlays and oversized blocks',()=>{
  const{api}=fixture();
  assert.equal(api.filterOCR({confidence:30,text:'No es seguro'}),'');
  assert.equal(api.filterOCR({confidence:90,text:'00:25'}),'');
  assert.equal(api.filterOCR({confidence:90,text:'Reproducir'}),'');
  assert.equal(api.filterOCR({confidence:90,text:'123456'}),'');
  assert.equal(api.filterOCR({confidence:90,text:'Una frase\nen dos líneas.'}),'Una frase en dos líneas.');
});
test('AI must explicitly classify a subtitle and return plain bounded text',()=>{
  const{api}=fixture();assert.equal(api.parseAI('{"isSubtitle":false,"text":"Un cartel"}'),'');
  assert.equal(api.parseAI('{"isSubtitle":true,"text":"Hola."}'),'Hola.');
  assert.equal(api.parseAI('{"isSubtitle":true,"text":"'+ 'a'.repeat(501) +'"}'),'');
});
test('unchanged frames and repeated recognitions are not read or billed twice',async()=>{
  const f=fixture();await f.reader.tick();await f.reader.tick();f.advance(1000);await f.reader.tick();
  assert.equal(f.calls(),1);assert.deepEqual(f.spoken,['Una frase.']);
  f.frame('frame-2');await f.reader.tick();assert.equal(f.calls(),2);assert.deepEqual(f.spoken,['Una frase.']);
});
test('an empty image interval releases an identical cue that appears again',async()=>{
  const f=fixture();await f.reader.tick();f.advance(1000);f.frame('blank');f.result('');await f.reader.tick();
  f.advance(1000);await f.reader.tick();f.advance(1000);f.frame('again');f.result('Una frase.');await f.reader.tick();
  assert.deepEqual(f.spoken,['Una frase.','Una frase.']);
});
test('pause, seeking, OFF and native sources never capture frames',async()=>{
  let captures=0;const f=fixture({capture:async()=>{captures++;return 'image'}});
  f.video.paused=true;await f.reader.tick();f.video.paused=false;f.video.seeking=true;await f.reader.tick();
  f.video.seeking=false;f.app.state.modoNarradorGlobal='off';await f.reader.tick();
  f.app.state.modoNarradorGlobal='lector';f.app.state.effectiveFuente='visual';await f.reader.tick();assert.equal(captures,0);
});
test('a source change invalidates recognition already in flight',async()=>{
  let resolve;const f=fixture({recognize:()=>new Promise(r=>resolve=r)});
  const pending=f.reader.tick();await new Promise(setImmediate);f.app.state.effectiveFuente='track';f.reader.stop();resolve('Viejo subtítulo.');await pending;
  assert.deepEqual(f.spoken,[]);
});
test('a seek invalidates the captured media timestamp',async()=>{
  let resolve;const f=fixture({recognize:()=>new Promise(r=>resolve=r)});
  const pending=f.reader.tick();await new Promise(setImmediate);f.video.currentTime=120;resolve('Antes del salto.');await pending;assert.deepEqual(f.spoken,[]);
});
test('the same image output reaches reader and synthesizer through one voice entry',async()=>{
  const f=fixture();await f.reader.tick();f.app.state.modoNarradorGlobal='sintetizador';f.reader.reset();f.frame('another');f.result('Otra frase.');await f.reader.tick();
  assert.deepEqual(f.spoken,['Una frase.','Otra frase.']);
});
test('AI has a bounded call interval and a session request ceiling',async()=>{
  const f=fixture();f.app.state.effectiveFuente='ai';f.app.recognitionSettings={interval:2000,maxRequests:1};
  await f.reader.tick();f.advance(2500);f.frame('two');await f.reader.tick();assert.equal(f.calls(),1);
  assert.ok(f.statuses.some(s=>s.includes('límite')));
});
test('providers receive only the cropped image and require consent before any fetch',async()=>{
  const{api}=fixture();const requests=[];const fetcher=async(url,options)=>{
    requests.push({url,options});return{ok:true,json:async()=>url.includes('google')?{candidates:[{content:{parts:[{text:'{"isSubtitle":true,"text":"Hola."}'}]}}]}:{output:[{content:[{type:'output_text',text:'{"isSubtitle":true,"text":"Hola."}'}]}]}};
  };
  const image='data:image/png;base64,YQ==';
  await assert.rejects(api.readAI(image,{model:'vision-model',modelSelectionVersion:2},'secret',null,fetcher),/Activá/);assert.equal(requests.length,0);
  assert.equal(await api.readAI(image,{consent:true,model:'vision-model',modelSelectionVersion:2},'secret',null,fetcher),'Hola.');
  assert.ok(!requests[0].url.includes('secret'));assert.equal(requests[0].options.headers['x-goog-api-key'],'secret');
  assert.equal(await api.readAI(image,{consent:true,provider:'openai',model:'vision-model',modelSelectionVersion:2},'secret',null,fetcher),'Hola.');
  assert.equal(JSON.parse(requests[1].options.body).store,false);
  assert.equal(JSON.parse(requests[1].options.body).input[0].content[1].image_url,image);
});
test('HTTP failures do not reflect provider response bodies or credentials',async()=>{
  const{api}=fixture();await assert.rejects(api.readAI('data:image/png;base64,YQ==',{consent:true,model:'model',modelSelectionVersion:2},'secret',null,async()=>({ok:false,status:401})),/HTTP 401/);
});


test('permanent AI request failures stop repeating until settings are changed',async()=>{
  let calls=0;const error=Object.assign(Error('Solicitud incorrecta'),{fatal:true});
  const f=fixture({recognize:async()=>{calls++;throw error}});f.app.state.effectiveFuente='ai';
  await f.reader.tick();f.advance(10000);f.frame('second');await f.reader.tick();
  assert.equal(calls,1);assert.equal(f.reader.getState().blocked,true);
  f.reader.reset();await f.reader.tick();assert.equal(calls,2);
});
