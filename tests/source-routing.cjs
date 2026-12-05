const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
test('source changes stop the previous reader and never start visual reading for OCR or AI',()=>{
  const calls=[], video={currentSrc:'video',src:'video'},track={label:'ES',language:'es',mode:'showing',cues:[1]};
  const app={state:{extensionActiva:true,fuenteSubGlobal:'ocr',modoNarradorGlobal:'lector'},CFG:{},
    video:{getMainVideo:()=>video},track:{videoHasUsableTracks:()=>true,pickBestTrack:()=>track,startTrack:()=>{calls.push('track');return true}},
    recognition:{start:()=>calls.push('image'),stop:()=>calls.push('stop-image')},
    visual:{startVisual:()=>calls.push('visual'),stopVisualObserver:()=>calls.push('stop-visual'),resetVisualDedupe(){}},
    voice:{detenerLectura:()=>calls.push('stop-voice')}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Extension/content/core/kwsr.pipeline.js'),'utf8'),
    {window:{KWSR:app},setInterval:()=>1,clearInterval(){},location:{hostname:'unrecognized.example'}});
  app.pipeline.rehookTick();assert.equal(app.state.effectiveFuente,'ocr');assert.ok(calls.includes('image'));assert.ok(!calls.includes('visual'));assert.ok(!calls.includes('track'));
  calls.length=0;app.state.fuenteSubGlobal='ai';app.pipeline.rehookTick();assert.equal(app.state.effectiveFuente,'ai');assert.ok(!calls.includes('visual'));
  calls.length=0;app.state.fuenteSubGlobal='track';app.pipeline.rehookTick();assert.equal(app.state.effectiveFuente,'track');assert.ok(calls.includes('stop-image'));assert.ok(calls.includes('track'));
});
