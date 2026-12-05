// OCR real sobre píxeles, sin API keys ni servicios externos.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launch}=require('./helpers/browser.cjs');
let browser;
before(async()=>{browser=await launch()});after(async()=>{await browser?.close()});
test('standalone Player reads burned-in subtitles offline and in fullscreen',async t=>{
  const page=await browser.newPage({viewport:{width:1000,height:1000}});t.after(()=>page.close());
  const errors=[],network=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:/,route=>{network.push(route.request().url());route.abort()});
  const file=process.env.KWSR_STANDALONE_PLAYER || '../deliverables/kathware-accessibility-player-3.1.0-beta.html';
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
  await page.evaluate(async()=>{
    const video=document.getElementById('videoPlayer'),canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;
    const ctx=canvas.getContext('2d');window.caption='Hola Kathy.';
    setInterval(()=>{ctx.fillStyle='black';ctx.fillRect(0,0,640,360);ctx.fillStyle='white';ctx.font='bold 36px sans-serif';ctx.textAlign='center';ctx.fillText(window.caption,320,315)},100);
    video.muted=true;video.srcObject=canvas.captureStream(10);await video.play();
  });
  await page.selectOption('#kwp-source','ocr');
  await page.selectOption('#modoNarrador','lector');
  await page.waitForFunction(()=>document.getElementById('sub-accesible').textContent.includes('Hola'),{timeout:30000});
  assert.match(await page.locator('#sub-accesible').textContent(),/Kathy/i);
  await page.getByRole('button',{name:'Pantalla completa',exact:true}).click();
  await page.waitForFunction(()=>document.fullscreenElement?.id==='kathware-local-player');
  await page.evaluate(()=>{window.caption='Segunda frase.'});
  await page.waitForFunction(()=>document.getElementById('sub-accesible').textContent.includes('Segunda'),{timeout:20000});
  assert.equal(await page.evaluate(()=>document.fullscreenElement.contains(document.getElementById('sub-accesible'))),true);
  const pixels=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=100;
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,100,100);
    const url=KathWareRecognition.crop(canvas,{top:0,bottom:100,left:0,right:100},null,[{x:20,y:20,width:30,height:30}]);
    const image=new Image();image.src=url;await image.decode();canvas.width=image.width;canvas.height=image.height;ctx.drawImage(image,0,0);
    return {masked:ctx.getImageData(60,60,1,1).data[0],caption:ctx.getImageData(160,160,1,1).data[0]};
  });
  assert.deepEqual(pixels,{masked:0,caption:255});
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
});
