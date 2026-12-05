const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });
async function setup(t, caption, shadow = false) {
  const page = await browser.newPage(); t.after(() => page.close());
  await page.setContent('<div id="host"></div>');
  await page.evaluate(({caption,shadow}) => {
    const root = shadow ? document.querySelector('#host').attachShadow({mode:'open'}) : document.querySelector('#host');
    root.innerHTML = '<style>#video-player{position:relative;width:640px;height:360px}video{width:640px;height:360px}.captions{position:absolute;bottom:30px;left:100px}p{display:table}</style><div id="video-player"><video></video><div class="captions">'+caption+'</div></div>';
    const video = root.querySelector('video');
    Object.defineProperty(video,'paused',{value:false});
    Object.defineProperty(video,'currentTime',{value:100});
    window.spoken=[];
    window.KWSR={state:{extensionActiva:true,effectiveFuente:'visual',currentVideo:video,modoNarradorGlobal:'lector'}, CFG:{},
      voice:{shouldReadNow:()=>true,leerTextoAccesible:text=>spoken.push(text)}};
    // Sin KWSR.platforms: la detección no puede depender del sitio.
  }, {caption,shadow});
  for (const file of ['core/kwsr.renderers.js','core/kwsr.visual.js','readers/kwsr.incremental.js']) {
    await page.addScriptTag({path:path.join(__dirname,'../Extension/content',file)});
  }
  await page.evaluate(()=>{KWSR.visual.startVisual();KWSR.visual.pollVisualTick()});
  return page;
}
const cases = [
  ['timedtext','<div class="player-timedtext-text-container"><span>Una frase de prueba.</span></div>'],
  ['cue-rows','<span data-testid="cueBoxRowTextCue">Una frase de prueba.</span>'],
  ['hive','<span class="hive-subtitle-renderer-line">Una frase de prueba.</span>'],
  ['segmented','<div class="ytp-caption-window-container"><span class="ytp-caption-segment">Una frase de prueba.</span></div>'],
  ['rolling','<div class="theoplayer-texttracks"><span>Una frase de prueba.</span></div>'],
  ['grouped-table','<div><p>Una frase de prueba.</p></div>'],
  ['videojs','<div class="vjs-text-track-display"><div class="vjs-text-track-cue">Una frase de prueba.</div></div>'],
  ['playkit','<span class="playkit-subtitle">Una frase de prueba.</span>'],
  ['plyr','<div class="plyr__captions"><span class="plyr__caption">Una frase de prueba.</span></div>']
];
for (const [kind,html] of cases) test('renderer '+kind+' works without platform information', async t => {
  const page = await setup(t,html);
  await page.waitForTimeout(150);
  await page.evaluate(()=>KWSR.visual.pollVisualTick());
  await page.waitForFunction(()=>spoken.length>0);
  assert.deepEqual(await page.evaluate(()=>spoken),['Una frase de prueba.']);
  assert.equal(await page.evaluate(()=>KWSR.state.visualSelectorChoice.source),kind);
});
test('the same incremental reader handles an open shadow root and then a replaced renderer', async t=>{
  const page=await setup(t,cases[4][1],true);
  await page.waitForFunction(()=>spoken.length===1);
  await page.evaluate(()=>{
    document.querySelector('#host').shadowRoot.querySelector('.captions').innerHTML='<span class="playkit-subtitle">Otra frase.</span>';
  });
  await page.waitForTimeout(1100);await page.evaluate(()=>KWSR.visual.pollVisualTick());
  await page.waitForFunction(()=>spoken.includes('Otra frase.'));
  assert.deepEqual(await page.evaluate(()=>spoken),['Una frase de prueba.','Otra frase.']);
});
test('cue policies reset when a renderer changes and then returns',async t=>{
  const page=await setup(t,cases[2][1]);
  await page.waitForFunction(()=>spoken.length===1);
  await page.evaluate(()=>{
    document.querySelector('.captions').innerHTML='<div class="theoplayer-texttracks"><span>Otra frase.</span></div>';
    KWSR.visual.pollVisualTick();
  });
  await page.waitForFunction(()=>spoken.includes('Otra frase.'));
  await page.evaluate(()=>{
    document.querySelector('.captions').innerHTML='<span class="hive-subtitle-renderer-line">Una frase de prueba.</span>';
    KWSR.visual.pollVisualTick();
  });
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(()=>spoken),['Una frase de prueba.','Otra frase.','Una frase de prueba.']);
});
